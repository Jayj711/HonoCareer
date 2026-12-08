import { useEffect, useState } from 'react'
import { request } from '../lib/api'
import { errText, fmtTime } from '../lib/util'
import type { Mode, Report, WeakPoint } from '../types'
import { DIMENSIONS } from '../types'
import {
  Badge,
  Btn,
  Card,
  Empty,
  Field,
  Input,
  Json,
  Select,
  Spinner,
  Textarea,
  toast,
} from '../ui'

export function ReportPage({
  sessionId,
  onSessionChange,
}: {
  sessionId: string
  onSessionChange: (id: string) => void
}) {
  const [input, setInput] = useState(sessionId)
  const [report, setReport] = useState<Report | null>(null)
  const [status, setStatus] = useState('')
  const [polling, setPolling] = useState(false)

  async function load(sid: string): Promise<Report> {
    const vo = await request<Report>({ path: `/api/v1/sessions/${sid}/report` })
    setReport(vo)
    setStatus(`已获取：status=${vo.status}`)
    return vo
  }

  async function fetchOnce() {
    const sid = input.trim()
    if (!sid) return
    onSessionChange(sid)
    setReport(null)
    setStatus('加载中…')
    try {
      await load(sid)
    } catch (e) {
      setStatus(errText(e))
    }
  }

  /** 报告异步生成：轮询到 ready / failed 或超时 */
  async function poll() {
    const sid = input.trim()
    if (!sid) return
    setPolling(true)
    setStatus('开始轮询（每 2s 一次，最多 40 次）…')
    try {
      for (let i = 1; i <= 40; i++) {
        try {
          const vo = await load(sid)
          if (vo.status === 'ready' || vo.status === 'failed') {
            setStatus(`轮询结束：status=${vo.status}`)
            break
          }
          setStatus(`第 ${i} 次：status=${vo.status}，继续等待…`)
        } catch (e) {
          setStatus(`第 ${i} 次：${errText(e)}，继续等待…`)
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
    } finally {
      setPolling(false)
    }
  }

  const mode: Mode = (report?.mode as Mode) ?? 'interview'
  const dimLabel = (key: string) => DIMENSIONS[mode].find((d) => d.key === key)?.label ?? key

  return (
    <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <div className="grid gap-4">
        <Card
          title="评分报告 GET /sessions/{id}/report"
          desc="结束会话后异步生成；未生成时返回 40401"
          actions={
            <>
              <Btn size="sm" variant="soft" onClick={() => void fetchOnce()}>
                查询
              </Btn>
              <Btn size="sm" variant="ghost" onClick={() => void poll()} disabled={polling || !input.trim()}>
                {polling ? <Spinner /> : null} 轮询生成状态
              </Btn>
            </>
          }
        >
          <div className="flex flex-wrap items-end gap-2">
            <Field label="sessionId" className="min-w-56 flex-1">
              <Input value={input} onChange={(e) => setInput(e.target.value)} />
            </Field>
          </div>
          {status ? <p className="mt-2 text-xs text-slate-400">{status}</p> : null}
        </Card>

        {report ? (
          <Card
            title={
              <span className="flex items-center gap-2">
                报告 #{report.reportId}
                <Badge tone={report.status === 'ready' ? 'green' : report.status === 'failed' ? 'red' : 'amber'}>
                  {report.status}
                </Badge>
                <Badge tone="blue">{report.mode}</Badge>
              </span>
            }
            desc={`generatedAt: ${fmtTime(report.generatedAt)} · 总分 ${report.overallScore ?? '-'}`}
          >
            <div className="grid gap-3">
              {report.summary ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-200">
                  {report.summary}
                </div>
              ) : null}

              {report.dimensions.map((d) => (
                <div key={d.key} className="rounded-lg border border-slate-800 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">
                      {d.label} <span className="text-xs text-slate-500">({d.key})</span>
                    </span>
                    <span className="text-sm text-sky-300">{d.score} / 100</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-slate-800">
                    <div
                      className="h-full rounded bg-sky-500"
                      style={{ width: `${Math.max(0, Math.min(100, d.score))}%` }}
                    />
                  </div>
                  <div className="mt-2 grid gap-1.5 text-xs sm:grid-cols-2">
                    <ItemList title="优点" items={d.strengths} tone="text-emerald-300" />
                    <ItemList title="问题" items={d.issues} tone="text-rose-300" />
                    <ItemList title="建议" items={d.suggestions} tone="text-sky-300" />
                    <ItemList title="证据" items={d.evidence} tone="text-slate-400" />
                  </div>
                </div>
              ))}

              {report.actionItems.length ? (
                <div>
                  <p className="mb-1 text-xs font-medium text-slate-400">行动项</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-200">
                    {report.actionItems.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {report.weakPointTags.length ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-slate-400">弱项标签：</span>
                  {report.weakPointTags.map((t) => (
                    <Badge key={t} tone="amber">
                      {dimLabel(t)}
                    </Badge>
                  ))}
                </div>
              ) : null}

              <details>
                <summary className="cursor-pointer text-[11px] text-slate-500">原始返回</summary>
                <div className="mt-2">
                  <Json value={report} max={4000} />
                </div>
              </details>
            </div>
          </Card>
        ) : (
          <Card title="报告内容">
            <Empty text="尚未获取报告，点击「查询」或「轮询生成状态」" />
          </Card>
        )}
      </div>

      <WeakPointsPanel sessionId={input.trim()} mode={report?.mode} />
    </div>
  )
}

function ItemList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items?.length) return null
  return (
    <div>
      <p className="text-slate-500">{title}</p>
      <ul className={`list-disc pl-4 ${tone}`}>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  )
}

function WeakPointsPanel({ sessionId, mode }: { sessionId: string; mode?: string }) {
  const [items, setItems] = useState<WeakPoint[]>([])
  const [filter, setFilter] = useState('')
  const [dimensionKey, setDimensionKey] = useState('expression')
  const [messageIds, setMessageIds] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const dims = DIMENSIONS[(mode === 'defense' ? 'defense' : 'interview') as Mode]

  async function load() {
    try {
      const list = await request<WeakPoint[]>({
        path: '/api/v1/weak-points',
        query: { mode: filter || undefined },
      })
      setItems(list)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void load()
    // 过滤条件变化时刷新
  }, [filter])

  async function create() {
    if (!sessionId) {
      toast('err', '先填 sessionId')
      return
    }
    setBusy(true)
    try {
      const ids = messageIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const vo = await request<WeakPoint>({
        method: 'POST',
        path: `/api/v1/sessions/${sessionId}/weak-points`,
        body: { dimensionKey, messageIds: ids.length ? ids : undefined, note: note.trim() || undefined },
      })
      toast('ok', `已标记 weakPointId=${vo.weakPointId}`)
      setMessageIds('')
      setNote('')
      await load()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    try {
      await request({ method: 'DELETE', path: `/api/v1/weak-points/${id}` })
      toast('ok', '已取消标记')
      await load()
    } catch (e) {
      toast('err', errText(e))
    }
  }

  return (
    <div className="grid gap-4 self-start">
      <Card
        title="标记弱项 POST /sessions/{id}/weak-points"
        desc="维度 + 关联消息 + 备注"
      >
        <div className="grid gap-2">
          <Field label="dimensionKey">
            <Select value={dimensionKey} onChange={(e) => setDimensionKey(e.target.value)}>
              {dims.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.key}（{d.label}）
                </option>
              ))}
            </Select>
          </Field>
          <Field label="messageIds（逗号分隔，可选）">
            <Input value={messageIds} onChange={(e) => setMessageIds(e.target.value)} placeholder="12,13" />
          </Field>
          <Field label="note（可选）">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Btn size="sm" onClick={() => void create()} disabled={busy || !sessionId}>
            {busy ? <Spinner /> : null} 标记
          </Btn>
        </div>
      </Card>

      <Card
        title="弱项列表 GET /weak-points"
        actions={
          <>
            <Select className="w-32" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">全部模式</option>
              <option value="interview">interview</option>
              <option value="defense">defense</option>
            </Select>
            <Btn size="sm" variant="ghost" onClick={() => void load()}>
              刷新
            </Btn>
          </>
        }
      >
        {items.length === 0 ? <Empty text="暂无弱项标记" /> : null}
        <div className="grid gap-2">
          {items.map((w) => (
            <div key={w.weakPointId} className="rounded-lg border border-slate-800 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-200">
                  #{w.weakPointId} <Badge tone="amber">{w.dimensionKey}</Badge>
                </span>
                <Btn size="sm" variant="danger" onClick={() => void remove(w.weakPointId)}>
                  删除
                </Btn>
              </div>
              <p className="mt-1 text-slate-500">
                session={w.sessionId ?? '-'} · messages={(w.messageIds ?? []).join(',') || '-'} ·{' '}
                {fmtTime(w.createdAt)}
              </p>
              {w.note ? <p className="mt-1 text-slate-300">{w.note}</p> : null}
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
