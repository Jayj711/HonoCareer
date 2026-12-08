import { useSyncExternalStore, useState } from 'react'
import { baseStore, logStore, tokenStore, apiUrl, type LogEntry } from './lib/api'
import { local } from './lib/util'
import { AccountPage } from './pages/AccountPage'
import { AssetsPage } from './pages/AssetsPage'
import { ChatPage } from './pages/ChatPage'
import { MemoryPage } from './pages/MemoryPage'
import { ProfilesPage } from './pages/ProfilesPage'
import { ReportPage } from './pages/ReportPage'
import { SessionsPage } from './pages/SessionsPage'
import { SpeechPage } from './pages/SpeechPage'
import { Badge, Btn, Empty, Input, Json, Toaster, cx, toast } from './ui'

type Tab =
  | 'account'
  | 'profiles'
  | 'resumes'
  | 'materials'
  | 'sessions'
  | 'chat'
  | 'report'
  | 'memory'
  | 'speech'

const TABS: { key: Tab; label: string; group: string }[] = [
  { key: 'account', label: '账号与令牌', group: '认证' },
  { key: 'profiles', label: '个人画像', group: '资料' },
  { key: 'resumes', label: '简历', group: '资料' },
  { key: 'materials', label: '答辩材料', group: '资料' },
  { key: 'sessions', label: '会话', group: '模拟' },
  { key: 'chat', label: '对话（SSE）', group: '模拟' },
  { key: 'report', label: '报告与弱项', group: '复盘' },
  { key: 'memory', label: '长期记忆', group: '复盘' },
  { key: 'speech', label: '语音 ASR/TTS', group: '其他' },
]

export default function App() {
  const [authed, setAuthed] = useState(() => Boolean(tokenStore.getAccess()))
  const [tab, setTab] = useState<Tab>(() => (local.get('hc.tab') as Tab) || 'profiles')
  const [sessionId, setSessionId] = useState(() => local.get('hc.sessionId'))
  const [showLogs, setShowLogs] = useState(false)

  function switchTab(next: Tab) {
    setTab(next)
    local.set('hc.tab', next)
  }

  function openSession(id: string) {
    setSessionId(id)
    local.set('hc.sessionId', id)
    switchTab('chat')
  }

  function onAuthChange() {
    const ok = Boolean(tokenStore.getAccess())
    setAuthed(ok)
    if (!ok) setTab('account')
  }

  // 未登录时强制展示账号页，避免进入需要鉴权的页面
  const shownTab: Tab = authed ? tab : 'account'

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-56 shrink-0 flex-col border-r border-slate-800 bg-slate-950/60">
        <div className="border-b border-slate-800 px-4 py-3">
          <h1 className="text-sm font-semibold text-slate-100">HonoCareer 联调控制台</h1>
          <p className="mt-0.5 text-[11px] text-slate-500">覆盖全部 50 个接口</p>
        </div>
        <nav className="flex-1 overflow-auto px-2 py-2">
          {groupTabs().map(([group, items]) => (
            <div key={group} className="mb-3">
              <p className="px-2 py-1 text-[10px] uppercase tracking-wide text-slate-600">{group}</p>
              {items.map((t) => (
                <button
                  key={t.key}
                  onClick={() => (authed || t.key === 'account' ? switchTab(t.key) : undefined)}
                  className={cx(
                    'mb-0.5 block w-full rounded px-2 py-1.5 text-left text-sm',
                    shownTab === t.key
                      ? 'bg-sky-600/20 text-sky-200'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200',
                    !authed && t.key !== 'account' && 'opacity-40',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-slate-800 px-3 py-2 text-[11px] text-slate-500">
          <p>
            当前会话：<span className="text-slate-300">{sessionId || '未选择'}</span>
          </p>
          <div className="mt-1.5 flex gap-1.5">
            <Btn size="sm" variant="ghost" onClick={() => setShowLogs(true)}>
              请求日志
            </Btn>
            {authed ? (
              <Badge tone="green">已登录</Badge>
            ) : (
              <Badge>未登录</Badge>
            )}
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/40 px-4 py-2">
          <BaseUrlBar />
          <div className="ml-auto flex items-center gap-2">
            <HealthCheck />
            {authed ? (
              <Btn
                size="sm"
                variant="ghost"
                onClick={() => {
                  tokenStore.clear()
                  toast('info', '本地令牌已清除（服务端 refreshToken 可能仍有效）')
                  onAuthChange()
                }}
              >
                清除本地令牌
              </Btn>
            ) : null}
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {shownTab === 'account' && <AccountPage onAuthChange={onAuthChange} />}
          {shownTab === 'profiles' && <ProfilesPage />}
          {shownTab === 'resumes' && <AssetsPage kind="resume" />}
          {shownTab === 'materials' && <AssetsPage kind="material" />}
          {shownTab === 'sessions' && <SessionsPage onOpenSession={openSession} />}
          {shownTab === 'chat' && <ChatPage sessionId={sessionId} onSessionChange={openSession} />}
          {shownTab === 'report' && <ReportPage sessionId={sessionId} onSessionChange={openSession} />}
          {shownTab === 'memory' && <MemoryPage />}
          {shownTab === 'speech' && <SpeechPage />}
        </div>
      </main>

      {showLogs ? <LogDrawer onClose={() => setShowLogs(false)} /> : null}
      <Toaster />
    </div>
  )
}

function groupTabs(): [string, typeof TABS][] {
  const order: string[] = []
  const map = new Map<string, typeof TABS>()
  for (const t of TABS) {
    if (!map.has(t.group)) {
      map.set(t.group, [])
      order.push(t.group)
    }
    map.get(t.group)!.push(t)
  }
  return order.map((g) => [g, map.get(g)!])
}

function BaseUrlBar() {
  const [value, setValue] = useState(() => baseStore.get())
  const effective = baseStore.get() || '（同源，经 Vite 代理到 127.0.0.1:8000）'

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
      <span>API 根地址</span>
      <Input
        className="w-64"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="留空走代理；如 http://127.0.0.1:8000"
      />
      <Btn
        size="sm"
        variant="ghost"
        onClick={() => {
          baseStore.set(value)
          toast('ok', `已保存 API 根地址：${baseStore.get() || '同源代理'}`)
        }}
      >
        保存
      </Btn>
      <span className="hidden lg:inline">当前：{effective}</span>
    </div>
  )
}

function HealthCheck() {
  const [state, setState] = useState('')

  async function check() {
    setState('检测中…')
    try {
      const resp = await fetch(apiUrl('/health'))
      const text = await resp.text()
      setState(`HTTP ${resp.status} ${text.slice(0, 80)}`)
    } catch (e) {
      setState(`失败：${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <>
      <Btn size="sm" variant="ghost" onClick={() => void check()}>
        GET /health
      </Btn>
      {state ? <span className="max-w-80 truncate text-[11px] text-slate-500">{state}</span> : null}
    </>
  )
}

function LogDrawer({ onClose }: { onClose: () => void }) {
  const logs = useSyncExternalStore(logStore.subscribe, logStore.get)
  const [open, setOpen] = useState<number | null>(null)

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
          <h2 className="text-sm font-semibold text-slate-100">请求日志（{logs.length}）</h2>
          <div className="flex gap-2">
            <Btn size="sm" variant="ghost" onClick={() => logStore.clear()}>
              清空
            </Btn>
            <Btn size="sm" variant="ghost" onClick={onClose}>
              关闭
            </Btn>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          {logs.length === 0 ? <Empty text="还没有请求" /> : null}
          <div className="grid gap-1.5">
            {logs.map((l) => (
              <div key={l.id} className="rounded border border-slate-800 bg-slate-900/40">
                <button
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs"
                  onClick={() => setOpen(open === l.id ? null : l.id)}
                >
                  <Badge
                    tone={l.state === 'ok' ? 'green' : l.state === 'error' ? 'red' : 'amber'}
                  >
                    {l.code ?? (l.state === 'pending' ? '…' : '-')}
                  </Badge>
                  <span className="font-mono text-slate-400">{l.method}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-slate-300">{l.path}</span>
                  <span className="shrink-0 text-slate-500">{l.durationMs != null ? `${l.durationMs}ms` : ''}</span>
                  <span className="shrink-0 text-slate-600">{l.time}</span>
                </button>
                {open === l.id ? (
                  <div className="border-t border-slate-800 px-2.5 py-2">
                    {l.message ? <p className="mb-1 text-xs text-rose-300">{l.message}</p> : null}
                    <p className="mb-1 text-[11px] text-slate-500">请求体</p>
                    <Json value={l.requestBody ?? null} max={600} />
                    <p className="mb-1 mt-2 text-[11px] text-slate-500">响应</p>
                    <Json value={(l.response as LogEntry['response']) ?? null} max={1600} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
