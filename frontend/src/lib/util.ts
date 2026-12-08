import { ApiError } from './api'

/** 把异常转成可展示的一行文本。 */
export function errText(e: unknown): string {
  if (e instanceof ApiError) return `[${e.code}] ${e.message}`
  if (e instanceof Error) return e.message
  return String(e)
}

/** 幂等键：优先用 crypto.randomUUID。 */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `c-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function fmtTime(v?: string | null): string {
  if (!v) return '-'
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleString('zh-CN', { hour12: false })
}

export function fmtSize(n?: number | null): string {
  if (n == null) return '-'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

/** JSON 文本框解析：空串返回 undefined；非法 JSON 抛错。 */
export function parseJsonField(text: string, label: string): unknown {
  const t = text.trim()
  if (!t) return undefined
  try {
    return JSON.parse(t)
  } catch {
    throw new Error(`${label} 不是合法 JSON`)
  }
}

/** 简单 localStorage 读写（string 值）。 */
export const local = {
  get: (k: string) => localStorage.getItem(k) ?? '',
  set: (k: string, v: string) => localStorage.setItem(k, v),
  del: (k: string) => localStorage.removeItem(k),
}
