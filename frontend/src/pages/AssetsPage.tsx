import { useEffect, useRef, useState } from 'react'
import { request } from '../lib/api'
import { usePaged } from '../lib/usePaged'
import { errText, fmtSize, fmtTime } from '../lib/util'
import type { AssetStatus, Resume } from '../types'
import { Badge, Btn, Card, Empty, Field, Json, Spinner, Textarea, toast } from '../ui'

type AssetKind = 'resume' | 'material'

interface AssetCfg {
  kind: AssetKind
  label: string
  base: string
  accept: string
  mimeHint: string
  /** 解析结果里可编辑的字段 */
  editable: string[]
}

const CFG: Record<AssetKind, AssetCfg> = {
  resume: {
    kind: 'resume',
    label: '简历',
    base: '/api/v1/resumes',
    accept: '.pdf,.docx',
    mimeHint: '仅支持 PDF / Word（docx），最大 10MB',
    editable: ['education', 'projects', 'skills', 'certificates'],
  },
  material: {
    kind: 'material',
    label: '答辩材料',
    base: '/api/v1/defense-materials',
    accept: '.pdf,.docx,.pptx',
    mimeHint: '仅支持 PDF / Word / PPT，最大 10MB',
    editable: ['topic', 'outline', 'keyPoints', 'methods', 'results', 'possibleQuestions'],
  },
}

function statusTone(s: AssetStatus): 'gray' | 'green' | 'amber' | 'red' | 'blue' {
  if (s === 'confirmed') return 'green'
  if (s === 'review_required') return 'amber'
  if (s === 'failed') return 'red'
  if (s === 'processing' || s === 'queued') return 'blue'
  return 'gray'
}

export function AssetsPage({ kind }: { kind: AssetKind }) {
  const cfg = CFG[kind]
  const idKey = kind === 'resume' ? 'resumeId' : 'materialId'
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const list = usePaged<Resume & { materialId?: string }>(
    (cursor) => request({ path: cfg.base, query: { cursor: cursor || undefined } }),
    kind,
  )

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="grid gap-4">
        <UploadCard cfg={cfg} onDone={() => void list.reset()} />
        <Card
          title={`${cfg.label}列表 GET ${cfg.base}`}
          desc="按 id 倒序游标分页"
          actions={
            <Btn size="sm" variant="ghost" onClick={() => void list.reset()} disabled={list.loading}>
              刷新
            </Btn>
          }
        >
          {list.error ? <p className="mb-2 text-xs text-rose-400">{list.error}</p> : null}
          {list.items.length === 0 && !list.loading ? <Empty text={`还没有${cfg.label}`} /> : null}
          <div className="grid gap-2">
            {list.items.map((item) => {
              const id = (item as unknown as Record<string, string>)[idKey]
              return (
                <button
                  key={id}
                  onClick={() => setSelectedId(id)}
                  className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-left hover:border-sky-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm text-slate-200">{item.fileName}</span>
                    <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    id={id} · {fmtSize(item.size)} · {fmtTime(item.createdAt)}
                  </p>
                </button>
              )
            })}
          </div>
          {list.hasMore ? (
            <div className="mt-3 text-center">
              <Btn size="sm" variant="ghost" onClick={() => void list.more()} disabled={list.loading}>
                {list.loading ? <Spinner /> : null} 加载更多
              </Btn>
            </div>
          ) : null}
        </Card>
      </div>

      <div>
        {selectedId ? (
          <AssetDetailCard
            key={selectedId}
            cfg={cfg}
            assetId={selectedId}
            idKey={idKey}
            onDeleted={() => {
              setSelectedId(null)
              void list.reset()
            }}
            onChanged={() => void list.reset()}
          />
        ) : (
          <Card title={`${cfg.label}详情`}>
            <Empty text={`在左侧选择一个${cfg.label}`} />
          </Card>
        )}
      </div>
    </div>
  )
}

function UploadCard({ cfg, onDone }: { cfg: AssetCfg; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)

  async function upload() {
    if (!file) return
    setLoading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const vo = await request<Record<string, string>>({
        method: 'POST',
        path: cfg.base,
        form,
      })
      toast('ok', `上传成功：${vo.fileName}，状态 ${vo.status}（下一步点「解析」）`)
      setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      onDone()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title={`上传${cfg.label} POST ${cfg.base}`} desc={cfg.mimeHint}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept={cfg.accept}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-xs text-slate-400 file:mr-3 file:rounded file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:text-slate-200"
        />
        <Btn size="sm" onClick={() => void upload()} disabled={!file || loading}>
          {loading ? <Spinner /> : null} 上传
        </Btn>
      </div>
    </Card>
  )
}

function AssetDetailCard({
  cfg,
  assetId,
  idKey,
  onDeleted,
  onChanged,
}: {
  cfg: AssetCfg
  assetId: string
  idKey: string
  onDeleted: () => void
  onChanged: () => void
}) {
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null)
  const [parsed, setParsed] = useState<Record<string, unknown> | null>(null)
  const [editText, setEditText] = useState('')
  const [busy, setBusy] = useState('')

  const base = `${cfg.base}/${assetId}`

  async function loadAll() {
    try {
      const d = await request<Record<string, unknown>>({ path: base })
      setDetail(d)
    } catch (e) {
      toast('err', errText(e))
    }
    try {
      const p = await request<Record<string, unknown>>({ path: `${base}/parse` })
      setParsed(p)
      const editable: Record<string, unknown> = {}
      for (const f of cfg.editable) if (p[f] !== undefined) editable[f] = p[f]
      setEditText(JSON.stringify(editable, null, 2))
    } catch {
      // 尚未解析时后端可能报不存在，属于预期
      setParsed(null)
    }
  }

  useEffect(() => {
    void loadAll()
  }, [assetId])

  async function withBusy(tag: string, fn: () => Promise<void>) {
    setBusy(tag)
    try {
      await fn()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  const triggerParse = () =>
    withBusy('parse', async () => {
      const job = await request<{ jobId: string; status: string }>({
        method: 'POST',
        path: `${base}/parse`,
      })
      toast('ok', `解析完成 jobId=${job.jobId} status=${job.status}（请核对后确认）`)
      await loadAll()
      onChanged()
    })

  const saveContent = () =>
    withBusy('save', async () => {
      let body: unknown
      try {
        body = JSON.parse(editText)
      } catch {
        throw new Error('解析内容不是合法 JSON')
      }
      await request({ method: 'PATCH', path: `${base}/parsed-content`, body })
      toast('ok', '解析内容已保存')
      await loadAll()
      onChanged()
    })

  const confirm = () =>
    withBusy('confirm', async () => {
      await request({ method: 'POST', path: `${base}/confirm` })
      toast('ok', '已确认，可用于创建会话')
      await loadAll()
      onChanged()
    })

  const remove = () =>
    withBusy('delete', async () => {
      if (!window.confirm('确认删除？')) return
      await request({ method: 'DELETE', path: base })
      toast('ok', '已删除')
      onDeleted()
    })

  const status = (detail?.status ?? parsed?.status ?? '') as AssetStatus | ''

  return (
    <Card
      title={`${cfg.label}详情 GET ${base}`}
      actions={
        <>
          <Btn size="sm" variant="soft" onClick={() => void triggerParse()} disabled={Boolean(busy)}>
            {busy === 'parse' ? <Spinner /> : null} 解析
          </Btn>
          <Btn size="sm" variant="danger" onClick={() => void remove()} disabled={Boolean(busy)}>
            删除
          </Btn>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="text-slate-200">{String(detail?.fileName ?? '')}</span>
          {status ? <Badge tone={statusTone(status)}>{status}</Badge> : null}
          <span>{fmtSize(detail?.size as number | undefined)}</span>
          <span>{String(detail?.mimeType ?? '')}</span>
        </div>

        {parsed ? (
          <>
            <Field
              label={`解析结果 PATCH ${base}/parsed-content`}
              hint={`可编辑字段：${cfg.editable.join(' / ')}（warnings 只读）`}
            >
              <Textarea rows={12} value={editText} onChange={(e) => setEditText(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Btn size="sm" onClick={() => void saveContent()} disabled={Boolean(busy)}>
                {busy === 'save' ? <Spinner /> : null} 保存解析内容
              </Btn>
              <Btn size="sm" variant="soft" onClick={() => void confirm()} disabled={Boolean(busy)}>
                {busy === 'confirm' ? <Spinner /> : null} 确认（POST confirm）
              </Btn>
            </div>
            <div>
              <p className="mb-1 text-xs text-slate-500">解析原始返回</p>
              <Json value={parsed} />
            </div>
          </>
        ) : (
          <div className="rounded-md border border-dashed border-slate-700 p-3 text-xs text-slate-500">
            尚未解析。点击右上角「解析」触发同步解析（LLM 抽取需数秒），完成后可编辑并确认。
          </div>
        )}

        <p className="text-[11px] text-slate-600">
          当前资源 id（{idKey}）：{assetId}
        </p>
      </div>
    </Card>
  )
}
