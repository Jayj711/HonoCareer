import { useEffect, useState } from 'react'
import { request } from '../lib/api'
import { errText, fmtTime } from '../lib/util'
import type { MemoryItem, MemorySettings } from '../types'
import { Badge, Btn, Card, Empty, Spinner, toast } from '../ui'

export function MemoryPage() {
  const [settings, setSettings] = useState<MemorySettings | null>(null)
  const [items, setItems] = useState<MemoryItem[]>([])
  const [busy, setBusy] = useState('')

  async function load() {
    try {
      const s = await request<MemorySettings>({ path: '/api/v1/users/me/memory-settings' })
      setSettings(s)
      const list = await request<MemoryItem[]>({ path: '/api/v1/users/me/memories' })
      setItems(list)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function toggle(enabled: boolean) {
    setBusy('toggle')
    try {
      await request({
        method: 'PATCH',
        path: '/api/v1/users/me/memory-settings',
        body: { enabled },
      })
      toast('ok', `长期记忆已${enabled ? '开启' : '关闭'}`)
      await load()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  async function clearAll() {
    if (!window.confirm('清除全部长期记忆？该操作不可恢复。')) return
    setBusy('clear')
    try {
      await request({ method: 'DELETE', path: '/api/v1/users/me/memories' })
      toast('ok', '已清除全部记忆')
      await load()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="grid max-w-4xl gap-4">
      <Card
        title="长期记忆设置 GET / PATCH /users/me/memory-settings"
        desc="enabled=false 时 Agent 不会读写长期记忆"
        actions={
          <Btn size="sm" variant="ghost" onClick={() => void load()}>
            刷新
          </Btn>
        }
      >
        {settings ? (
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={settings.enabled ? 'green' : 'gray'}>
              {settings.enabled ? '已开启' : '已关闭'}
            </Badge>
            <span className="text-xs text-slate-500">retentionPolicy: {settings.retentionPolicy ?? '-'}</span>
            <Btn
              size="sm"
              variant={settings.enabled ? 'danger' : 'primary'}
              onClick={() => void toggle(!settings.enabled)}
              disabled={busy === 'toggle'}
            >
              {busy === 'toggle' ? <Spinner /> : null}
              {settings.enabled ? '关闭长期记忆' : '开启长期记忆'}
            </Btn>
          </div>
        ) : (
          <p className="text-xs text-slate-500">加载中…</p>
        )}
      </Card>

      <Card
        title={`记忆摘要 GET /users/me/memories（${items.length} 条）`}
        actions={
          <Btn size="sm" variant="danger" onClick={() => void clearAll()} disabled={busy === 'clear' || items.length === 0}>
            {busy === 'clear' ? <Spinner /> : null} 清除全部
          </Btn>
        }
      >
        {items.length === 0 ? <Empty text="暂无记忆条目（会话结束时按设置沉淀）" /> : null}
        <div className="grid gap-2">
          {items.map((m) => (
            <div key={m.memoryId} className="rounded-lg border border-slate-800 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>#{m.memoryId}</span>
                <span>
                  source={m.source ?? '-'} · {fmtTime(m.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-200">{m.content}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
