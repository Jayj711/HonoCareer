import { useEffect, useRef, useState } from 'react'
import { request } from '../lib/api'
import { playAudio, startPcmRecorder, type PcmRecorder } from '../lib/audio'
import { subscribeSSE } from '../lib/sse'
import { errText, fmtTime, local, uid } from '../lib/util'
import type {
  AsrVO,
  ChatMessage,
  Modality,
  Page,
  SendVO,
  SessionDetail,
  TtsVO,
} from '../types'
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

type Kind = 'answer' | 'presentation'

interface Bubble {
  id: string
  role: 'user' | 'assistant'
  kind: string
  content: string
  inputMode?: string | null
  stage?: string | null
  createdAt?: string | null
  local?: boolean
}

interface StreamState {
  responseId: string
  status: string
  content: string
  log: string[]
  lastEventId: string
  finished: boolean
}

export function ChatPage({
  sessionId,
  onSessionChange,
}: {
  sessionId: string
  onSessionChange: (id: string) => void
}) {
  const [input, setInput] = useState(sessionId)
  const [detail, setDetail] = useState<SessionDetail | null>(null)
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [stream, setStream] = useState<StreamState | null>(null)
  const [text, setText] = useState('')
  const [kind, setKind] = useState<Kind>('answer')
  const [modality, setModality] = useState<Modality>('text')
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [asrBusy, setAsrBusy] = useState(false)
  const [audioId, setAudioId] = useState<string | null>(null)
  const recorderRef = useRef<PcmRecorder | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  /** 事件流状态的可变副本：避免在 setState 更新函数里累加（StrictMode 会双调用） */
  const streamRef = useRef<StreamState | null>(null)

  const firstPrompt = sessionId ? local.get(`hc.firstPrompt.${sessionId}`) : ''

  async function loadSession(sid: string) {
    if (!sid) {
      setDetail(null)
      setBubbles([])
      return
    }
    try {
      const d = await request<SessionDetail>({ path: `/api/v1/sessions/${sid}` })
      setDetail(d)
      setKind(d.stage === 'presentation' ? 'presentation' : 'answer')
      const saved = local.get(`hc.modality.${sid}`)
      if (saved === 'voice' || saved === 'text') setModality(saved)
      await loadAllMessages(sid)
    } catch (e) {
      toast('err', errText(e))
      setDetail(null)
      setBubbles([])
    }
  }

  /** 逐页拉完所有消息（正序），上限 20 页防止异常循环 */
  async function loadAllMessages(sid: string) {
    const all: ChatMessage[] = []
    let cursor = ''
    for (let i = 0; i < 20; i++) {
      const page = await request<Page<ChatMessage>>({
        path: `/api/v1/sessions/${sid}/messages`,
        query: { cursor: cursor || undefined, limit: 50 },
      })
      all.push(...page.items)
      if (!page.hasMore || !page.nextCursor) break
      cursor = page.nextCursor
    }
    setBubbles(
      all.map((m) => ({
        id: m.messageId,
        role: m.role,
        kind: m.kind,
        content: m.content,
        inputMode: m.inputMode,
        stage: m.stage,
        createdAt: m.createdAt,
      })),
    )
  }

  useEffect(() => {
    void loadSession(sessionId)
    return () => abortRef.current?.abort()
  }, [sessionId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [bubbles, stream?.content])

  function startStream(responseId: string, resumeFrom?: string) {
    if (!sessionId) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const prev = streamRef.current
    const prefix = resumeFrom && prev?.responseId === responseId ? prev.content : ''
    const initial: StreamState = {
      responseId,
      status: resumeFrom ? `重连中（Last-Event-ID=${resumeFrom}）` : '已提交，等待事件…',
      content: prefix,
      log: [],
      lastEventId: resumeFrom ?? '',
      finished: false,
    }
    streamRef.current = initial
    setStream({ ...initial })

    void subscribeSSE(
      `/api/v1/sessions/${sessionId}/responses/${responseId}/events`,
      {
        signal: ctrl.signal,
        lastEventId: resumeFrom,
        onEvent(ev) {
          const s = streamRef.current
          if (!s || s.responseId !== responseId) return
          // 后端帧结构：{ type, responseId, eventId, timestamp, data: {业务字段} }
          const envelope = (ev.data ?? {}) as Record<string, unknown>
          const data = (envelope.data ?? {}) as Record<string, unknown>
          s.lastEventId = ev.id || s.lastEventId
          s.log = [...s.log, `${ev.id}:${ev.event}`].slice(-60)
          switch (ev.event) {
            case 'queued':
              s.status = '排队中（queued）'
              break
            case 'thinking':
              s.status = 'AI 思考中（thinking）'
              break
            case 'stage_changed':
              s.status = `阶段切换 → ${String(data.stage ?? '')}`
              setDetail((d) => (d ? { ...d, stage: String(data.stage ?? d.stage) } : d))
              break
            case 'tool_started':
            case 'tool_finished':
              s.status = `${ev.event}: ${String(data.tool ?? data.name ?? '')}`
              break
            case 'message_delta':
              s.status = '生成中（message_delta）'
              s.content += String(data.content ?? '')
              break
            case 'message_completed':
              s.status = '消息完成（message_completed）'
              if (typeof data.content === 'string') s.content = data.content
              break
            case 'report_ready':
              s.status = `报告就绪 reportId=${String(data.reportId ?? '')}`
              setDetail((d) => (d ? { ...d, status: 'completed', reportStatus: 'ready' } : d))
              break
            case 'error':
              s.status = `错误：${String(data.message ?? '')}`
              break
            case 'done':
              s.status = '完成（done）'
              s.finished = true
              break
            default:
              s.status = ev.event
          }
          setStream({ ...s })
        },
        onError(err) {
          const s = streamRef.current
          if (!s || s.responseId !== responseId) return
          s.status = `事件流异常：${err.message}`
          setStream({ ...s })
        },
        onDone() {
          // 断点续传时若没有新事件，服务端会直接结束流：补一个终态文案
          const s = streamRef.current
          if (s && s.responseId === responseId && !s.finished) {
            s.status = '事件流结束（无新事件）'
            setStream({ ...s })
          }
          void loadAllMessages(sessionId)
          void request<SessionDetail>({ path: `/api/v1/sessions/${sessionId}` })
            .then(setDetail)
            .catch(() => undefined)
        },
      },
    )
  }

  async function send() {
    const content = text.trim()
    if (!content || !sessionId) return
    setSending(true)
    try {
      const clientMessageId = uid()
      const vo = await request<SendVO>({
        method: 'POST',
        path: `/api/v1/sessions/${sessionId}/messages`,
        body: {
          clientMessageId,
          kind,
          content,
          inputMode: modality,
          audioId: audioId ?? undefined,
        },
      })
      setBubbles((prev) => [
        ...prev,
        {
          id: `local-${clientMessageId}`,
          role: 'user',
          kind,
          content,
          inputMode: modality,
          stage: detail?.stage ?? null,
          local: true,
        },
      ])
      setText('')
      setAudioId(null)
      startStream(vo.responseId)
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setSending(false)
    }
  }

  async function toggleRecord() {
    if (recording) {
      const rec = recorderRef.current
      recorderRef.current = null
      setRecording(false)
      if (!rec) return
      setAsrBusy(true)
      try {
        const blob = await rec.stop()
        if (blob.size < 3200) {
          toast('info', '录音太短（<0.1s），请重试')
          return
        }
        const form = new FormData()
        form.append('audio', new File([blob], 'speech.pcm', { type: 'application/octet-stream' }))
        if (sessionId) form.append('sessionId', sessionId)
        const vo = await request<AsrVO>({ method: 'POST', path: '/api/v1/speech/asr', form })
        setText(vo.text)
        setAudioId(vo.audioId)
        setModality('voice')
        toast('ok', `识别完成（confidence=${vo.confidence ?? '-'}），请核对文本后再发送`)
      } catch (e) {
        toast('err', errText(e))
      } finally {
        setAsrBusy(false)
      }
      return
    }
    try {
      recorderRef.current = await startPcmRecorder()
      setRecording(true)
      toast('info', '开始录音（16kHz PCM），说完再点一次停止')
    } catch (e) {
      toast('err', errText(e))
    }
  }

  async function speak(b: Bubble) {
    try {
      const vo = await request<TtsVO>({
        method: 'POST',
        path: '/api/v1/speech/tts',
        body: { text: b.content.slice(0, 400) },
      })
      await playAudio(vo.audioUrl)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  return (
    <div className="grid gap-4">
      <Card title="对话联调" desc="消息发送 → 订阅 SSE 事件流（含断点续传），语音可录音转写与朗读">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="sessionId" className="min-w-56 flex-1">
            <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="填入会话 id" />
          </Field>
          <Btn variant="soft" onClick={() => onSessionChange(input.trim())}>
            载入会话
          </Btn>
          <Btn variant="ghost" onClick={() => void loadAllMessages(sessionId)} disabled={!sessionId}>
            刷新消息
          </Btn>
        </div>
        {detail ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Badge tone="blue">{detail.mode ?? '-'}</Badge>
            <Badge>{detail.scene ?? '-'}</Badge>
            <Badge tone={detail.status === 'active' ? 'green' : 'gray'}>{detail.status}</Badge>
            <span>stage: {detail.stage ?? '-'}</span>
            <span>报告: {detail.reportStatus ?? '未生成'}</span>
          </div>
        ) : sessionId ? (
          <p className="mt-2 text-xs text-slate-500">未能加载会话（id 是否属于当前账号？）</p>
        ) : (
          <p className="mt-2 text-xs text-slate-500">在「会话」页创建后会自动载入</p>
        )}
      </Card>

      <Card
        title="消息记录"
        actions={
          <span className="text-[11px] text-slate-500">共 {bubbles.length} 条</span>
        }
      >
        <div className="max-h-[46vh] space-y-3 overflow-auto pr-1">
          {firstPrompt && bubbles.length === 0 ? (
            <div className="max-w-[85%] rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
              <p className="mb-1 text-[11px] text-slate-500">AI 开场（创建会话时生成）</p>
              <p className="whitespace-pre-wrap text-sm text-slate-200">{firstPrompt}</p>
            </div>
          ) : null}

          {bubbles.length === 0 ? <Empty text="暂无消息" /> : null}

          {bubbles.map((b) => (
            <div
              key={b.id}
              className={b.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
            >
              <div
                className={
                  b.role === 'user'
                    ? 'max-w-[85%] rounded-lg border border-sky-800 bg-sky-950/50 px-3 py-2'
                    : 'max-w-[85%] rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2'
                }
              >
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span>{b.role === 'user' ? '我' : 'AI'}</span>
                  <Badge tone={b.kind === 'question' ? 'amber' : 'gray'}>{b.kind}</Badge>
                  {b.inputMode ? <Badge tone="blue">{b.inputMode}</Badge> : null}
                  {b.stage ? <span>stage={b.stage}</span> : null}
                  {b.createdAt ? <span>{fmtTime(b.createdAt)}</span> : null}
                  {b.local ? <span>（本地回显）</span> : null}
                </div>
                <p className="whitespace-pre-wrap text-sm text-slate-100">{b.content}</p>
                {b.role === 'assistant' ? (
                  <div className="mt-1.5 flex gap-2">
                    <Btn size="sm" variant="ghost" onClick={() => void speak(b)}>
                      🔊 朗读（TTS）
                    </Btn>
                    <Btn
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void navigator.clipboard?.writeText(b.content).then(() => toast('ok', '已复制'))
                      }
                    >
                      复制
                    </Btn>
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {stream ? (
            <div className="flex justify-start">
              <div className="w-full max-w-[92%] rounded-lg border border-emerald-900/60 bg-emerald-950/20 px-3 py-2">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-emerald-300/80">
                  <Badge tone="green">SSE responseId={stream.responseId}</Badge>
                  <span>{stream.status}</span>
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => startStream(stream.responseId, stream.lastEventId || undefined)}
                    disabled={!stream.lastEventId}
                  >
                    带 Last-Event-ID 重连
                  </Btn>
                  <Btn size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
                    断开
                  </Btn>
                  <Btn
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      streamRef.current = null
                      setStream(null)
                    }}
                  >
                    收起
                  </Btn>
                </div>
                {stream.content ? (
                  <p className="whitespace-pre-wrap text-sm text-emerald-50">{stream.content}</p>
                ) : stream.finished ? null : (
                  <p className="text-sm text-emerald-50">（尚无增量内容）</p>
                )}
                <details className="mt-1">
                  <summary className="cursor-pointer text-[11px] text-slate-500">
                    事件序列（{stream.log.length}）
                  </summary>
                  <p className="mt-1 break-all font-mono text-[10px] text-slate-500">
                    {stream.log.join(' → ')}
                  </p>
                </details>
              </div>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </Card>

      <Card title="发送消息 POST /sessions/{id}/messages">
        <div className="grid gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="kind">
              <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="w-40">
                <option value="answer">answer（回答）</option>
                <option value="presentation">presentation（陈述）</option>
              </Select>
            </Field>
            <Field label="inputMode">
              <Select
                value={modality}
                onChange={(e) => setModality(e.target.value as Modality)}
                className="w-32"
              >
                <option value="text">text</option>
                <option value="voice">voice</option>
              </Select>
            </Field>
            <Btn
              variant={recording ? 'danger' : 'soft'}
              onClick={() => void toggleRecord()}
              disabled={asrBusy || !sessionId}
            >
              {asrBusy ? <Spinner /> : null}
              {recording ? '⏹ 停止录音并识别' : '🎙 录音转文字'}
            </Btn>
            {audioId ? <Badge tone="blue">audioId={audioId}</Badge> : null}
          </div>
          <Field label="content">
            <Textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="输入或录音后核对文本…  Ctrl/⌘+Enter 发送"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void send()
              }}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Btn onClick={() => void send()} disabled={sending || !text.trim() || !sessionId}>
              {sending ? <Spinner /> : null} 发送
            </Btn>
            {detail?.status && detail.status !== 'active' ? (
              <span className="text-xs text-amber-400">会话不在进行中，发送会被拒绝（40001）</span>
            ) : null}
          </div>
          <details>
            <summary className="cursor-pointer text-[11px] text-slate-500">查看当前会话原始详情</summary>
            <div className="mt-2">
              <Json value={detail} />
            </div>
          </details>
        </div>
      </Card>
    </div>
  )
}
