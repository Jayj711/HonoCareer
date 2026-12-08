/**
 * SSE 客户端。浏览器原生 EventSource 无法带 Authorization 头，
 * 所以改用 fetch + ReadableStream 手工解析 text/event-stream。
 */
import { ApiError, apiUrl, refreshTokens, tokenStore } from './api'

export interface SseEvent {
  id: string
  event: string
  data: unknown
}

export interface SubscribeOptions {
  /** 断点续传：只接收 id 大于该值的事件 */
  lastEventId?: string
  signal?: AbortSignal
  onEvent: (ev: SseEvent) => void
  onError?: (err: Error) => void
  /** 流结束（收到 done 或连接关闭） */
  onDone?: () => void
}

/** 解析单帧（已按空行切分）。 */
function parseFrame(raw: string): SseEvent | null {
  let id = ''
  let event = ''
  const data: string[] = []
  for (const line of raw.split('\n')) {
    if (!line || line.startsWith(':')) continue
    const idx = line.indexOf(':')
    const field = idx === -1 ? line : line.slice(0, idx)
    let value = idx === -1 ? '' : line.slice(idx + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'id') id = value
    else if (field === 'event') event = value
    else if (field === 'data') data.push(value)
  }
  if (!data.length) return null
  const text = data.join('\n')
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {
    /* 保留原始文本 */
  }
  return { id, event: event || 'message', data: parsed }
}

export async function subscribeSSE(path: string, opts: SubscribeOptions, retried = false): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' }
  const token = tokenStore.getAccess()
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (opts.lastEventId) headers['Last-Event-ID'] = opts.lastEventId

  let resp: Response
  try {
    resp = await fetch(apiUrl(path), { headers, signal: opts.signal })
  } catch (e) {
    if (opts.signal?.aborted) return
    const err = e instanceof Error ? e : new Error('SSE 连接失败')
    opts.onError?.(err)
    return
  }

  const contentType = resp.headers.get('content-type') ?? ''
  // 鉴权失败时后端返回的是普通 JSON Result 而非事件流
  if (contentType.includes('application/json')) {
    const body = (await resp.json()) as { code: number; message: string }
    if ((body.code === 40102 || body.code === 40101) && !retried) {
      if (await refreshTokens()) {
        return subscribeSSE(path, opts, true)
      }
    }
    opts.onError?.(new ApiError(body.code, body.message))
    return
  }

  if (!resp.ok || !resp.body) {
    opts.onError?.(new ApiError(resp.status, `HTTP ${resp.status}`))
    return
  }

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      for (;;) {
        const sep = buffer.indexOf('\n\n')
        if (sep === -1) break
        const frame = buffer.slice(0, sep)
        buffer = buffer.slice(sep + 2)
        const ev = parseFrame(frame)
        if (ev) opts.onEvent(ev)
      }
    }
    // 收尾：最后一帧可能没有空行结尾
    const tail = buffer.trim()
    if (tail) {
      const ev = parseFrame(tail)
      if (ev) opts.onEvent(ev)
    }
    opts.onDone?.()
  } catch (e) {
    if (opts.signal?.aborted) return
    opts.onError?.(e instanceof Error ? e : new Error('SSE 读取失败'))
  }
}
