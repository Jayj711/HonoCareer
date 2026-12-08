import { useEffect, useMemo, useState } from 'react'
import { request } from '../lib/api'
import { usePaged } from '../lib/usePaged'
import { errText, fmtTime, parseJsonField } from '../lib/util'
import type { Profile, ProfileMatch, ProfileType, Resume } from '../types'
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

const TYPES: { key: ProfileType; label: string }[] = [
  { key: 'employment', label: '就业' },
  { key: 'volunteer', label: '志愿者' },
  { key: 'club', label: '社团' },
  { key: 'defense', label: '答辩' },
]

const SCENES = [
  ['employment', '就业面试'],
  ['volunteer', '志愿者面试'],
  ['club', '社团面试'],
  ['thesis', '毕业论文答辩'],
  ['research', '科研答辩'],
  ['course', '课程答辩'],
] as const

export function ProfilesPage() {
  const [typeFilter, setTypeFilter] = useState('')
  const [selected, setSelected] = useState<Profile | null>(null)
  /** 简历导入会改画像版本，递增后让详情卡重新拉取 */
  const [detailNonce, setDetailNonce] = useState(0)

  const list = usePaged<Profile>(
    (cursor) =>
      request({
        path: '/api/v1/profiles',
        query: { type: typeFilter || undefined, cursor: cursor || undefined },
      }),
    typeFilter,
  )

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="grid gap-4">
        <CreateProfileCard onCreated={() => void list.reset()} />
        <Card
          title="画像列表 GET /profiles"
          desc="按 id 倒序游标分页，可按 type 过滤"
          actions={
            <>
              <Select
                className="w-32"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">全部类型</option>
                {TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
              <Btn size="sm" variant="ghost" onClick={() => void list.reset()} disabled={list.loading}>
                刷新
              </Btn>
            </>
          }
        >
          {list.error ? <p className="mb-2 text-xs text-rose-400">{list.error}</p> : null}
          {list.items.length === 0 && !list.loading ? (
            <Empty text="还没有画像，先在上面新建一个" />
          ) : null}
          <div className="grid gap-2">
            {list.items.map((p) => (
              <button
                key={p.profileId}
                onClick={() => setSelected(p)}
                className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2 text-left hover:border-sky-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-slate-200">{p.displayName}</span>
                  <span className="flex shrink-0 gap-1">
                    <Badge tone="blue">{p.type}</Badge>
                    <Badge tone={p.completionStatus === 'ready' ? 'green' : 'amber'}>
                      {p.completionStatus}
                    </Badge>
                    <Badge>v{p.version}</Badge>
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  id={p.profileId} · {fmtTime(p.updatedAt)}
                </p>
              </button>
            ))}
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

      <div className="grid gap-4">
        {selected ? (
          <ProfileDetailCard
            profile={selected}
            refreshKey={detailNonce}
            onClose={() => setSelected(null)}
            onChanged={() => void list.reset()}
          />
        ) : (
          <Card title="画像详情">
            <Empty text="在左侧选择一个画像" />
          </Card>
        )}
        <MatchCard onPick={setSelected} />
        <ResumeImportCard
          profile={selected}
          onChanged={() => {
            setDetailNonce((n) => n + 1)
            void list.reset()
          }}
        />
      </div>
    </div>
  )
}

function CreateProfileCard({ onCreated }: { onCreated: () => void }) {
  const [type, setType] = useState<ProfileType>('employment')
  const [displayName, setDisplayName] = useState('')
  const [baseInfoText, setBaseInfoText] = useState('{\n  "name": "张三",\n  "school": "某某大学",\n  "major": "计算机科学与技术"\n}')
  const [detailText, setDetailText] = useState('{}')
  const [loading, setLoading] = useState(false)

  async function submit() {
    setLoading(true)
    try {
      const baseInfo = parseJsonField(baseInfoText, 'baseInfo') as Record<string, unknown> | undefined
      const detail = (parseJsonField(detailText, 'detail') as Record<string, unknown> | undefined) ?? {}
      const vo = await request<{ profileId: string }>({
        method: 'POST',
        path: '/api/v1/profiles',
        body: { type, displayName, baseInfo, detail },
      })
      toast('ok', `创建成功 profileId=${vo.profileId}`)
      setDisplayName('')
      onCreated()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="新增画像 POST /profiles" desc="detail 必填（dict），baseInfo 可选">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="type">
          <Select value={type} onChange={(e) => setType(e.target.value as ProfileType)}>
            {TYPES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.key}（{t.label}）
              </option>
            ))}
          </Select>
        </Field>
        <Field label="displayName">
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="如：求职-产品经理版" />
        </Field>
        <Field label="baseInfo（JSON，可留空）" className="sm:col-span-2">
          <Textarea rows={4} value={baseInfoText} onChange={(e) => setBaseInfoText(e.target.value)} />
        </Field>
        <Field label="detail（JSON，必填）" className="sm:col-span-2">
          <Textarea rows={3} value={detailText} onChange={(e) => setDetailText(e.target.value)} />
        </Field>
      </div>
      <Btn className="mt-3" onClick={() => void submit()} disabled={loading || !displayName.trim()}>
        {loading ? <Spinner /> : null} 创建
      </Btn>
    </Card>
  )
}

function ProfileDetailCard({
  profile,
  refreshKey,
  onClose,
  onChanged,
}: {
  profile: Profile
  refreshKey: number
  onClose: () => void
  onChanged: () => void
}) {
  const [fresh, setFresh] = useState<Profile | null>(null)
  const [displayName, setDisplayName] = useState(profile.displayName)
  const [detailText, setDetailText] = useState('{}')
  const [baseInfoText, setBaseInfoText] = useState('')
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const vo = await request<Profile>({ path: `/api/v1/profiles/${profile.profileId}` })
      setFresh(vo)
      setDisplayName(vo.displayName)
      setBaseInfoText(vo.baseInfo ? JSON.stringify(vo.baseInfo, null, 2) : '')
      setDetailText(JSON.stringify(vo.detail ?? {}, null, 2))
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // 切换选中画像、或外部（简历导入）改动了版本时重新拉详情
  }, [profile.profileId, refreshKey])

  async function save() {
    if (!fresh) return
    setLoading(true)
    try {
      const body: Record<string, unknown> = { version: fresh.version, displayName }
      const detail = parseJsonField(detailText, 'detail')
      if (detail !== undefined) body.detail = detail
      const baseInfo = parseJsonField(baseInfoText, 'baseInfo')
      if (baseInfo !== undefined) body.baseInfo = baseInfo
      await request({ method: 'PATCH', path: `/api/v1/profiles/${profile.profileId}`, body })
      toast('ok', '已保存（version +1）')
      await load()
      onChanged()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  async function remove() {
    if (!window.confirm('确认删除该画像？')) return
    try {
      await request({ method: 'DELETE', path: `/api/v1/profiles/${profile.profileId}` })
      toast('ok', '已删除')
      onClose()
      onChanged()
    } catch (e) {
      toast('err', errText(e))
    }
  }

  return (
    <Card
      title={`画像详情 GET /profiles/${profile.profileId}`}
      actions={
        <>
          <Btn size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
            刷新
          </Btn>
          <Btn size="sm" variant="danger" onClick={() => void remove()}>
            删除
          </Btn>
        </>
      }
    >
      {fresh ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-1">
            <Badge tone="blue">{fresh.type}</Badge>
            <Badge tone={fresh.completionStatus === 'ready' ? 'green' : 'amber'}>{fresh.completionStatus}</Badge>
            <Badge>version {fresh.version}</Badge>
          </div>
          <Field label="displayName">
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </Field>
          <Field label="baseInfo（JSON，留空表示不更新）">
            <Textarea rows={4} value={baseInfoText} onChange={(e) => setBaseInfoText(e.target.value)} />
          </Field>
          <Field label="detail（JSON）">
            <Textarea rows={7} value={detailText} onChange={(e) => setDetailText(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Btn size="sm" onClick={() => void save()} disabled={loading}>
              {loading ? <Spinner /> : null} PATCH 保存
            </Btn>
          </div>
          <div>
            <p className="mb-1 text-xs text-slate-500">原始返回</p>
            <Json value={fresh} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500">加载中…</p>
      )}
    </Card>
  )
}

function MatchCard({ onPick }: { onPick: (p: Profile) => void }) {
  const [scene, setScene] = useState<string>('employment')
  const [items, setItems] = useState<ProfileMatch[]>([])
  const [loading, setLoading] = useState(false)

  async function run() {
    setLoading(true)
    try {
      const vo = await request<ProfileMatch[]>({
        path: '/api/v1/profiles/matches',
        query: { scene },
      })
      setItems(vo)
      if (vo.length === 0) toast('info', '没有匹配到画像')
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="画像匹配 GET /profiles/matches" desc="按场景推荐可用画像">
      <div className="flex items-end gap-2">
        <Field label="scene" className="flex-1">
          <Select value={scene} onChange={(e) => setScene(e.target.value)}>
            {SCENES.map(([k, label]) => (
              <option key={k} value={k}>
                {k}（{label}）
              </option>
            ))}
          </Select>
        </Field>
        <Btn variant="soft" onClick={() => void run()} disabled={loading}>
          {loading ? <Spinner /> : null} 匹配
        </Btn>
      </div>
      <div className="mt-3 grid gap-2">
        {items.map((m) => (
          <div key={m.profileId} className="rounded border border-slate-800 px-2.5 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-200">
                profileId={m.profileId}
                {m.isRecommended ? ' ⭐' : ''}
              </span>
              <Badge tone="blue">{m.type}</Badge>
            </div>
            {m.matchReason ? <p className="mt-1 text-slate-500">{m.matchReason}</p> : null}
            <Btn
              size="sm"
              variant="ghost"
              className="mt-1"
              onClick={() =>
                void request<Profile>({ path: `/api/v1/profiles/${m.profileId}` })
                  .then(onPick)
                  .catch((e) => toast('err', errText(e)))
              }
            >
              查看详情
            </Btn>
          </div>
        ))}
      </div>
    </Card>
  )
}

function ResumeImportCard({ profile, onChanged }: { profile: Profile | null; onChanged: () => void }) {
  const [resumes, setResumes] = useState<Resume[]>([])
  const [resumeId, setResumeId] = useState('')
  const [fields, setFields] = useState<string[]>(['skills'])
  const [loading, setLoading] = useState(false)

  const ALLOWED = useMemo(() => ['education', 'projects', 'skills', 'certificates'], [])

  async function loadResumes() {
    try {
      const page = await request<{ items: Resume[] }>({ path: '/api/v1/resumes' })
      setResumes(page.items.filter((r) => r.status === 'confirmed'))
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void loadResumes()
  }, [])

  async function run() {
    if (!profile) return
    setLoading(true)
    try {
      const vo = await request<{ importedFields?: string[]; version: number }>({
        method: 'POST',
        path: `/api/v1/profiles/${profile.profileId}/resume-import`,
        body: { resumeId, selectedFields: fields },
      })
      toast('ok', `导入完成：${(vo.importedFields ?? []).join(', ') || '无'}，version=${vo.version}`)
      onChanged()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="从简历导入 POST /profiles/{id}/resume-import" desc="仅支持已确认（confirmed）简历">
      {!profile ? (
        <Empty text="先选择一个画像" />
      ) : (
        <div className="grid gap-3">
          <Field label="resumeId">
            <Select value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
              <option value="">请选择已确认简历</option>
              {resumes.map((r) => (
                <option key={r.resumeId} value={r.resumeId}>
                  {r.fileName}（{r.resumeId}）
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex flex-wrap gap-3">
            {ALLOWED.map((f) => (
              <label key={f} className="flex items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={fields.includes(f)}
                  onChange={(e) =>
                    setFields((prev) => (e.target.checked ? [...prev, f] : prev.filter((x) => x !== f)))
                  }
                />
                {f}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Btn size="sm" variant="ghost" onClick={() => void loadResumes()}>
              刷新简历
            </Btn>
            <Btn size="sm" onClick={() => void run()} disabled={loading || !resumeId || fields.length === 0}>
              {loading ? <Spinner /> : null} 导入
            </Btn>
          </div>
        </div>
      )}
    </Card>
  )
}
