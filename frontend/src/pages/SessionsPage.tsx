import { useEffect, useMemo, useState } from 'react'
import { request } from '../lib/api'
import { usePaged } from '../lib/usePaged'
import { errText, fmtTime, local, uid } from '../lib/util'
import type {
  Material,
  Modality,
  Mode,
  Profile,
  ProfileType,
  Resume,
  Scene,
  SessionCreated,
  SessionDetail,
  SessionItem,
} from '../types'
import { DEFENSE_SCENES, INTERVIEW_SCENES, SCENE_LABELS } from '../types'
import {
  Badge,
  Btn,
  Card,
  Empty,
  Field,
  Input,
  Json,
  Kv,
  Select,
  Spinner,
  toast,
} from '../ui'

const MODE_TO_PROFILE: Record<Mode, ProfileType> = {
  interview: 'employment', // 占位，实际按 scene 细分
  defense: 'defense',
}

function profileTypeOf(scene: Scene, mode: Mode): ProfileType {
  if (mode === 'defense') return 'defense'
  return scene as ProfileType
}

const STATUS_TONE: Record<string, 'green' | 'amber' | 'gray' | 'red' | 'blue'> = {
  active: 'green',
  generating_report: 'blue',
  completed: 'gray',
  failed: 'red',
  cancelled: 'amber',
}

export function SessionsPage({
  onOpenSession,
}: {
  onOpenSession: (sessionId: string) => void
}) {
  const [detailId, setDetailId] = useState<string | null>(null)
  /** 详情页的修改/结束/删除会改变列表数据，递增后让列表重新拉取 */
  const [listNonce, setListNonce] = useState(0)

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <CreateSessionCard onCreated={onOpenSession} />
      <div className="grid gap-4">
        <SessionListCard onDetail={setDetailId} onOpen={onOpenSession} nonce={listNonce} />
        {detailId ? (
          <SessionDetailCard
            key={detailId}
            sessionId={detailId}
            onOpen={onOpenSession}
            onChanged={() => setListNonce((n) => n + 1)}
            onDeleted={() => {
              setDetailId(null)
              setListNonce((n) => n + 1)
            }}
          />
        ) : (
          <Card title="会话详情">
            <Empty text="在列表点「详情」查看 / 修改 / 结束 / 删除" />
          </Card>
        )}
      </div>
    </div>
  )
}

function CreateSessionCard({ onCreated }: { onCreated: (sessionId: string) => void }) {
  const [mode, setMode] = useState<Mode>('interview')
  const [scene, setScene] = useState<Scene>('employment')
  const [modality, setModality] = useState<Modality>('text')
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [profileId, setProfileId] = useState('')
  const [resumes, setResumes] = useState<Resume[]>([])
  const [resumeId, setResumeId] = useState('')
  const [materials, setMaterials] = useState<Material[]>([])
  const [materialIds, setMaterialIds] = useState<string[]>([])
  const [cfg, setCfg] = useState<Record<string, string>>({})
  const [clientSessionId, setClientSessionId] = useState(() => uid())
  const [loading, setLoading] = useState(false)

  const scenes = mode === 'interview' ? INTERVIEW_SCENES : DEFENSE_SCENES
  const needProfileType = profileTypeOf(scene, mode)

  // mode 切换后 scene 可能非法
  useEffect(() => {
    const allowed = mode === 'interview' ? INTERVIEW_SCENES : DEFENSE_SCENES
    if (!allowed.includes(scene)) setScene(allowed[0])
  }, [mode, scene])

  async function loadProfiles() {
    try {
      const page = await request<{ items: Profile[] }>({
        path: '/api/v1/profiles',
        query: { type: needProfileType },
      })
      setProfiles(page.items)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  async function loadAssets() {
    try {
      const rs = await request<{ items: Resume[] }>({ path: '/api/v1/resumes' })
      setResumes(rs.items.filter((r) => r.status === 'confirmed'))
      const ms = await request<{ items: Material[] }>({ path: '/api/v1/defense-materials' })
      setMaterials(ms.items.filter((m) => m.status === 'confirmed'))
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void loadProfiles()
    // scene 决定画像类型
  }, [needProfileType])

  useEffect(() => {
    void loadAssets()
  }, [])

  async function match() {
    try {
      const list = await request<{ profileId: string; matchReason?: string }[]>({
        path: '/api/v1/profiles/matches',
        query: { scene },
      })
      if (list.length === 0) {
        toast('info', '没有匹配画像，请先在「画像」页创建')
        return
      }
      setProfileId(list[0].profileId)
      toast('ok', `已选择推荐画像 ${list[0].profileId}（${list[0].matchReason ?? '无说明'}）`)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  async function create() {
    setLoading(true)
    try {
      const sceneConfig = Object.fromEntries(
        Object.entries(cfg).filter(([, v]) => v.trim() !== ''),
      )
      const body = {
        mode,
        scene,
        sceneConfig: Object.keys(sceneConfig).length ? sceneConfig : undefined,
        profileId,
        modality,
        resumeId: mode === 'interview' && resumeId ? resumeId : undefined,
        materialIds: mode === 'defense' && materialIds.length ? materialIds : undefined,
        clientSessionId,
      }
      const vo = await request<SessionCreated>({
        method: 'POST',
        path: '/api/v1/sessions',
        body,
      })
      local.set(`hc.modality.${vo.sessionId}`, modality)
      if (vo.firstPrompt) local.set(`hc.firstPrompt.${vo.sessionId}`, vo.firstPrompt)
      toast('ok', `会话已创建 sessionId=${vo.sessionId}（stage=${vo.stage}）`)
      onCreated(vo.sessionId)
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setLoading(false)
    }
  }

  const cfgFields = useMemo(() => {
    if (scene === 'employment') return [['targetRole', '目标岗位'], ['jobDescription', '岗位 JD']] as const
    if (scene === 'volunteer') return [['activityType', '志愿活动类型']] as const
    if (scene === 'club') return [['targetClub', '目标社团']] as const
    return [['defenseType', '答辩类型'], ['topic', '课题']] as const
  }, [scene])

  return (
    <Card
      title="创建会话 POST /sessions"
      desc="clientSessionId 幂等：重复提交返回同一会话"
      actions={
        <>
          <Btn size="sm" variant="ghost" onClick={() => void loadProfiles()}>
            刷新画像
          </Btn>
          <Btn size="sm" variant="ghost" onClick={() => void loadAssets()}>
            刷新材料
          </Btn>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="mode">
          <Select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as Mode)
              setProfileId('')
            }}
          >
            <option value="interview">interview（面试）</option>
            <option value="defense">defense（答辩）</option>
          </Select>
        </Field>
        <Field label="scene">
          <Select
            value={scene}
            onChange={(e) => {
              setScene(e.target.value as Scene)
              setProfileId('')
            }}
          >
            {scenes.map((s) => (
              <option key={s} value={s}>
                {s}（{SCENE_LABELS[s]}）
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={`profileId（需要类型 ${needProfileType}）`}
          hint={`共 ${profiles.length} 个可用画像`}
        >
          <div className="flex gap-2">
            <Select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              <option value="">请选择画像</option>
              {profiles.map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.displayName}（{p.profileId}）
                </option>
              ))}
            </Select>
            <Btn size="sm" variant="soft" onClick={() => void match()}>
              匹配
            </Btn>
          </div>
        </Field>
        <Field label="modality">
          <Select value={modality} onChange={(e) => setModality(e.target.value as Modality)}>
            <option value="text">text（文字）</option>
            <option value="voice">voice（语音）</option>
          </Select>
        </Field>

        {mode === 'interview' ? (
          <Field label="resumeId（可选，需已确认）" className="sm:col-span-2">
            <Select value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
              <option value="">不使用简历</option>
              {resumes.map((r) => (
                <option key={r.resumeId} value={r.resumeId}>
                  {r.fileName}（{r.resumeId}）
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="materialIds（可选，多选，需已确认）" className="sm:col-span-2">
            <div className="max-h-28 overflow-auto rounded-md border border-slate-800 p-2">
              {materials.length === 0 ? (
                <p className="text-[11px] text-slate-500">没有已确认的答辩材料</p>
              ) : null}
              {materials.map((m) => (
                <label key={m.materialId} className="flex items-center gap-2 py-0.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={materialIds.includes(m.materialId)}
                    onChange={(e) =>
                      setMaterialIds((prev) =>
                        e.target.checked ? [...prev, m.materialId] : prev.filter((x) => x !== m.materialId),
                      )
                    }
                  />
                  {m.fileName}（{m.materialId}）
                </label>
              ))}
            </div>
          </Field>
        )}

        {cfgFields.map(([key, label]) => (
          <Field key={key} label={`sceneConfig.${key}`}>
            <Input
              value={cfg[key] ?? ''}
              onChange={(e) => setCfg((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={label}
            />
          </Field>
        ))}

        <Field label="clientSessionId（幂等键）" className="sm:col-span-2">
          <div className="flex gap-2">
            <Input value={clientSessionId} onChange={(e) => setClientSessionId(e.target.value)} />
            <Btn size="sm" variant="ghost" onClick={() => setClientSessionId(uid())}>
              重新生成
            </Btn>
          </div>
        </Field>
      </div>

      <Btn className="mt-3" onClick={() => void create()} disabled={loading || !profileId}>
        {loading ? <Spinner /> : null} 创建并进入对话
      </Btn>
    </Card>
  )
}

function SessionListCard({
  onDetail,
  onOpen,
  nonce,
}: {
  onDetail: (id: string) => void
  onOpen: (id: string) => void
  nonce: number
}) {
  const [mode, setMode] = useState('')
  const [status, setStatus] = useState('')

  const list = usePaged<SessionItem>(
    (cursor) =>
      request({
        path: '/api/v1/sessions',
        query: { mode: mode || undefined, status: status || undefined, cursor: cursor || undefined },
      }),
    `${mode}|${status}|${nonce}`,
  )

  return (
    <Card
      title="会话列表 GET /sessions"
      desc="按 id 倒序游标分页，可按 mode / status 过滤"
      actions={
        <>
          <Select className="w-28" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="">全部模式</option>
            <option value="interview">interview</option>
            <option value="defense">defense</option>
          </Select>
          <Select className="w-32" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {['active', 'generating_report', 'completed', 'failed', 'cancelled'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Btn size="sm" variant="ghost" onClick={() => void list.reset()}>
            刷新
          </Btn>
        </>
      }
    >
      {list.error ? <p className="mb-2 text-xs text-rose-400">{list.error}</p> : null}
      {list.items.length === 0 && !list.loading ? <Empty text="还没有会话" /> : null}
      <div className="grid gap-2">
        {list.items.map((s) => (
          <div key={s.sessionId} className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm text-slate-200">
                  #{s.sessionId} {s.title ?? ''}
                </p>
                <p className="text-[11px] text-slate-500">
                  {s.mode} / {s.scene} · {fmtTime(s.startedAt)} ·{' '}
                  {s.overallScore != null ? `总分 ${s.overallScore}` : '无评分'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Badge tone={STATUS_TONE[s.status] ?? 'gray'}>{s.status}</Badge>
                <Btn size="sm" variant="ghost" onClick={() => onDetail(s.sessionId)}>
                  详情
                </Btn>
                <Btn size="sm" variant="soft" onClick={() => onOpen(s.sessionId)}>
                  对话
                </Btn>
              </div>
            </div>
          </div>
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
  )
}

function SessionDetailCard({
  sessionId,
  onOpen,
  onChanged,
  onDeleted,
}: {
  sessionId: string
  onOpen: (id: string) => void
  onChanged: () => void
  onDeleted: () => void
}) {
  const [detail, setDetail] = useState<SessionDetail | null>(null)
  const [title, setTitle] = useState('')
  const [modality, setModality] = useState('')
  const [busy, setBusy] = useState('')

  async function load() {
    try {
      const vo = await request<SessionDetail>({ path: `/api/v1/sessions/${sessionId}` })
      setDetail(vo)
      setTitle('')
    } catch (e) {
      toast('err', errText(e))
    }
  }

  useEffect(() => {
    void load()
  }, [sessionId])

  async function patch() {
    setBusy('patch')
    try {
      const body: Record<string, unknown> = {}
      if (title.trim()) body.title = title.trim()
      if (modality) body.modality = modality
      await request({ method: 'PATCH', path: `/api/v1/sessions/${sessionId}`, body })
      toast('ok', '已更新')
      setModality('')
      await load()
      onChanged()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  async function finish() {
    setBusy('finish')
    try {
      const vo = await request<{ status: string; reportId?: string | null }>({
        method: 'POST',
        path: `/api/v1/sessions/${sessionId}/finish`,
        body: { reason: 'user_end' },
      })
      toast('ok', `已结束：status=${vo.status}${vo.reportId ? `，reportId=${vo.reportId}` : '，报告生成中'}`)
      await load()
      onChanged()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  async function remove() {
    if (!window.confirm('删除会话会同时删除消息/事件/报告/弱项，确认？')) return
    setBusy('delete')
    try {
      await request({ method: 'DELETE', path: `/api/v1/sessions/${sessionId}` })
      toast('ok', '已删除')
      onDeleted()
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <Card
      title={`会话详情 GET /sessions/${sessionId}`}
      actions={
        <>
          <Btn size="sm" variant="ghost" onClick={() => void load()}>
            刷新
          </Btn>
          <Btn size="sm" variant="soft" onClick={() => onOpen(sessionId)}>
            进入对话
          </Btn>
          <Btn size="sm" variant="danger" onClick={() => void remove()} disabled={Boolean(busy)}>
            删除
          </Btn>
        </>
      }
    >
      {detail ? (
        <div className="grid gap-3">
          <div>
            <Kv k="status" v={detail.status} />
            <Kv k="mode / scene" v={`${detail.mode ?? '-'} / ${detail.scene ?? '-'}`} />
            <Kv k="stage" v={detail.stage ?? '-'} />
            <Kv k="reportStatus" v={detail.reportStatus ?? '未开始'} />
            <Kv k="messagePageUrl" v={detail.messagePageUrl ?? '-'} />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="title" className="sm:col-span-2">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="新标题（留空不改）" />
            </Field>
            <Field label="modality">
              <Select value={modality} onChange={(e) => setModality(e.target.value)}>
                <option value="">不变</option>
                <option value="text">text</option>
                <option value="voice">voice</option>
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant="soft" onClick={() => void patch()} disabled={Boolean(busy)}>
              {busy === 'patch' ? <Spinner /> : null} PATCH 修改
            </Btn>
            <Btn size="sm" onClick={() => void finish()} disabled={Boolean(busy)}>
              {busy === 'finish' ? <Spinner /> : null} 结束并生成报告
            </Btn>
          </div>
          <Json value={{ sceneConfig: detail.sceneConfig, profileSnapshotSummary: detail.profileSnapshotSummary }} />
        </div>
      ) : (
        <p className="text-xs text-slate-500">加载中…</p>
      )}
    </Card>
  )
}

// 避免未使用告警（MODE_TO_PROFILE 保留给后续扩展）
void MODE_TO_PROFILE
