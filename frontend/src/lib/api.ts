/**
 * 后端 API 客户端：
 * - 统一解包 Result{code,message,data,requestId}，code !== 0 抛 ApiError
 * - access token 注入；遇 40102 自动用 refreshToken 换新并重试一次
 * - 每次请求写入日志（供页面底部「请求日志」抽屉查看）
 */
export type Result<T> = {
  code: number
  message: string
  data: T
  requestId?: string
}

export class ApiError extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
    this.name = 'ApiError'
  }
}

/* ------------------------------- 存储 ------------------------------- */

const K_ACCESS = 'hc.accessToken'
const K_REFRESH = 'hc.refreshToken'
const K_BASE = 'hc.apiBase'

export const tokenStore = {
  getAccess: () => localStorage.getItem(K_ACCESS) ?? '',
  getRefresh: () => localStorage.getItem(K_REFRESH) ?? '',
  set(access: string, refresh?: string) {
    localStorage.setItem(K_ACCESS, access)
    if (refresh !== undefined) localStorage.setItem(K_REFRESH, refresh)
  },
  clear() {
    localStorage.removeItem(K_ACCESS)
    localStorage.removeItem(K_REFRESH)
  },
}

/** API 根地址：留空则走同源（Vite 代理 /api），也可填 http://127.0.0.1:8000 */
export const baseStore = {
  get: () => localStorage.getItem(K_BASE) ?? '',
  set(v: string) {
    localStorage.setItem(K_BASE, v.trim().replace(/\/+$/, ''))
  },
}

export function apiUrl(path: string): string {
  return baseStore.get() + path
}

/* ------------------------------- 日志 ------------------------------- */

export interface LogEntry {
  id: number
  time: string
  method: string
  path: string
  state: 'pending' | 'ok' | 'error'
  code?: number
  message?: string
  durationMs?: number
  requestBody?: unknown
  response?: unknown
}

let logSeq = 0
let logs: LogEntry[] = []
const logListeners = new Set<() => void>()

function emitLogs() {
  logListeners.forEach((fn) => fn())
}

export const logStore = {
  subscribe(fn: () => void) {
    logListeners.add(fn)
    return () => logListeners.delete(fn)
  },
  get: () => logs,
  clear() {
    logs = []
    emitLogs()
  },
}

function pushLog(entry: LogEntry) {
  logs = [entry, ...logs].slice(0, 200)
  emitLogs()
}

function patchLog(id: number, patch: Partial<LogEntry>) {
  logs = logs.map((l) => (l.id === id ? { ...l, ...patch } : l))
  emitLogs()
}

/* ------------------------------ 刷新令牌 ------------------------------ */

let refreshing: Promise<boolean> | null = null

/** 用 refreshToken 换一对新令牌；并发调用共享同一个刷新过程。 */
export async function refreshTokens(): Promise<boolean> {
  if (refreshing) return refreshing
  const rt = tokenStore.getRefresh()
  if (!rt) return false
  refreshing = (async () => {
    try {
      const data = await request<{ accessToken: string; refreshToken: string }>({
        method: 'POST',
        path: '/api/v1/auth/refresh',
        body: { refreshToken: rt },
        skipAuth: true,
        autoRefresh: false,
      })
      tokenStore.set(data.accessToken, data.refreshToken)
      return true
    } catch {
      tokenStore.clear()
      return false
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

/* ------------------------------- 请求 ------------------------------- */

type Query = Record<string, string | number | boolean | undefined | null>

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  path: string
  query?: Query
  body?: unknown
  form?: FormData
  skipAuth?: boolean
  autoRefresh?: boolean
  rawLog?: boolean
}

function buildUrl(path: string, query?: Query): string {
  let url = apiUrl(path)
  if (!query) return url
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

export async function request<T>(opts: RequestOptions): Promise<T> {
  const method = opts.method ?? 'GET'
  const url = buildUrl(opts.path, opts.query)
  const started = performance.now()
  const logId = ++logSeq

  pushLog({
    id: logId,
    time: new Date().toLocaleTimeString(),
    method,
    path: url,
    state: 'pending',
    requestBody: opts.form ? '[FormData]' : opts.body,
  })

  const headers: Record<string, string> = {}
  if (!opts.skipAuth) {
    const token = tokenStore.getAccess()
    if (token) headers['Authorization'] = `Bearer ${token}`
  }

  let payload: BodyInit | undefined
  if (opts.form) {
    payload = opts.form
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(opts.body)
  }

  const elapsed = () => Math.round(performance.now() - started)

  let resp: Response
  try {
    resp = await fetch(url, { method, headers, body: payload })
  } catch (e) {
    const msg = e instanceof Error ? e.message : '网络请求失败'
    patchLog(logId, { state: 'error', code: -1, message: msg, durationMs: elapsed() })
    throw new ApiError(-1, `网络错误：${msg}`)
  }

  const text = await resp.text()
  let json: Result<T> | null = null
  try {
    json = text ? (JSON.parse(text) as Result<T>) : null
  } catch {
    /* 非 JSON，例如 302 或纯文本 */
  }

  if (!resp.ok) {
    const msg = `HTTP ${resp.status}`
    patchLog(logId, { state: 'error', code: resp.status, message: msg, durationMs: elapsed() })
    throw new ApiError(resp.status, msg)
  }

  if (json === null) {
    patchLog(logId, {
      state: 'ok',
      durationMs: elapsed(),
      response: text.slice(0, 2000),
    })
    return text as unknown as T
  }

  patchLog(logId, {
    state: json.code === 0 ? 'ok' : 'error',
    code: json.code,
    message: json.message,
    durationMs: elapsed(),
    response: json,
  })

  // 令牌过期 / 无效：自动刷新一次后重试
  if (
    (json.code === 40102 || json.code === 40101) &&
    opts.autoRefresh !== false &&
    !opts.skipAuth &&
    tokenStore.getRefresh()
  ) {
    const ok = await refreshTokens()
    if (ok) {
      return request<T>({ ...opts, autoRefresh: false })
    }
  }

  if (json.code !== 0) {
    throw new ApiError(json.code, json.message || '请求失败')
  }

  return json.data
}
