import { useCallback, useEffect, useRef, useState } from 'react'
import type { Page } from '../types'
import { errText } from './util'

/** 游标分页列表：reset 从第一页重新拉，more 追加下一页。 */
export function usePaged<T>(load: (cursor: string) => Promise<Page<T>>, key: string, auto = true) {
  const [items, setItems] = useState<T[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const loadRef = useRef(load)
  loadRef.current = load

  const reset = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const page = await loadRef.current('')
      setItems(page.items)
      setCursor(page.nextCursor)
      setHasMore(page.hasMore)
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  const more = useCallback(async () => {
    if (!cursor || loading) return
    setLoading(true)
    setError('')
    try {
      const page = await loadRef.current(cursor)
      setItems((prev) => [...prev, ...page.items])
      setCursor(page.nextCursor)
      setHasMore(page.hasMore)
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [cursor, loading])

  useEffect(() => {
    if (auto) void reset()
    // key 变化即重新加载
  }, [key, reset, auto])

  return { items, hasMore, loading, error, reset, more }
}
