import { useRef, useState } from 'react'
import { apiUrl, request, tokenStore } from '../lib/api'
import { playAudio, startPcmRecorder, type PcmRecorder } from '../lib/audio'
import { errText } from '../lib/util'
import type { AsrVO, TtsVO } from '../types'
import { Badge, Btn, Card, Field, Input, Json, Select, Spinner, Textarea, toast } from '../ui'

const VOICES = ['xiaoyun', 'xiaogang', 'ruoxi', 'sijia', 'sitong', 'laomei']

export function SpeechPage() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <AsrCard />
      <TtsCard />
    </div>
  )
}

function AsrCard() {
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<AsrVO | null>(null)
  const [sessionId, setSessionId] = useState('')
  const [lastBlob, setLastBlob] = useState<Blob | null>(null)
  const recorderRef = useRef<PcmRecorder | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  async function toggleRecord() {
    if (recording) {
      const rec = recorderRef.current
      recorderRef.current = null
      setRecording(false)
      if (!rec) return
      setBusy(true)
      try {
        const blob = await rec.stop()
        setLastBlob(blob)
        if (blob.size < 3200) {
          toast('info', '录音太短，请重新录制')
          return
        }
        await upload(blob)
      } catch (e) {
        toast('err', errText(e))
      } finally {
        setBusy(false)
      }
      return
    }
    try {
      recorderRef.current = await startPcmRecorder()
      setRecording(true)
    } catch (e) {
      toast('err', errText(e))
    }
  }

  async function upload(blob: Blob, name = 'speech.pcm') {
    const form = new FormData()
    form.append('audio', new File([blob], name, { type: 'application/octet-stream' }))
    if (sessionId.trim()) form.append('sessionId', sessionId.trim())
    const vo = await request<AsrVO>({ method: 'POST', path: '/api/v1/speech/asr', form })
    setResult(vo)
    toast('ok', `识别完成（${vo.text.length} 字）`)
  }

  async function uploadFile(file: File) {
    setBusy(true)
    try {
      setLastBlob(file)
      await upload(file, file.name)
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="语音识别 POST /speech/asr"
      desc="后端按 16kHz 单声道 PCM 提交阿里云 NLS；录音已由前端重采样"
    >
      <div className="grid gap-3">
        <Field label="sessionId（可选，ASR 记录归属会话）">
          <Input value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="留空则不关联" />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Btn variant={recording ? 'danger' : 'primary'} onClick={() => void toggleRecord()} disabled={busy}>
            {busy ? <Spinner /> : null}
            {recording ? '⏹ 停止并识别' : '🎙 开始录音'}
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept=".pcm,.wav,.mp3,.m4a"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void uploadFile(f)
              e.target.value = ''
            }}
          />
          <Btn variant="soft" onClick={() => fileRef.current?.click()} disabled={busy}>
            上传音频文件
          </Btn>
          {lastBlob ? (
            <Btn
              variant="ghost"
              onClick={() => {
                const url = URL.createObjectURL(lastBlob)
                const a = document.createElement('a')
                a.href = url
                a.download = 'recorded.pcm'
                a.click()
                URL.revokeObjectURL(url)
              }}
            >
              下载本次 PCM
            </Btn>
          ) : null}
          {recording ? <Badge tone="red">录音中…</Badge> : null}
        </div>
        <p className="text-[11px] text-slate-500">
          注意：阿里云一句话识别默认按 16kHz PCM 解析，浏览器直接上传 mp3/webm 会被判为无效音频；
          录音路径已在前端做线性重采样，能直接通过。
        </p>
        {result ? (
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge tone="green">audioId={result.audioId}</Badge>
              <Badge tone="blue">confidence={result.confidence ?? '-'}</Badge>
              {result.durationMs != null ? <Badge>durationMs={result.durationMs}</Badge> : null}
            </div>
            <div className="rounded border border-slate-800 bg-slate-950/60 p-2 text-sm text-slate-100">
              {result.text || '（空结果）'}
            </div>
            <Json value={result} />
          </div>
        ) : null}
      </div>
    </Card>
  )
}

function TtsCard() {
  const [text, setText] = useState('你好，这是一段来自 HonoCareer 的语音合成测试。')
  const [voiceId, setVoiceId] = useState('xiaoyun')
  const [speed, setSpeed] = useState('1')
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState<TtsVO | null>(null)
  const [downloadInfo, setDownloadInfo] = useState('')

  async function synth() {
    setBusy('tts')
    try {
      const body: Record<string, unknown> = { text }
      if (voiceId) body.voiceId = voiceId
      const sp = Number(speed)
      if (!Number.isNaN(sp) && sp > 0) body.speed = sp
      const vo = await request<TtsVO>({ method: 'POST', path: '/api/v1/speech/tts', body })
      setResult(vo)
      toast('ok', '合成完成，正在播放')
      await playAudio(vo.audioUrl)
    } catch (e) {
      toast('err', errText(e))
    } finally {
      setBusy('')
    }
  }

  /** GET /speech/audio/{id} 是 302 跳 OSS；用 redirect:manual 验证跳转本身 */
  async function checkDownload() {
    if (!result?.audioId) return
    setBusy('dl')
    try {
      const resp = await fetch(apiUrl(`/api/v1/speech/audio/${result.audioId}`), {
        headers: { Authorization: `Bearer ${tokenStore.getAccess()}` },
        redirect: 'manual',
      })
      setDownloadInfo(
        `type=${resp.type} status=${resp.status}（opaqueredirect / 0 即代表后端返回了 302 跳转）`,
      )
    } catch (e) {
      setDownloadInfo(`请求失败：${errText(e)}`)
    } finally {
      setBusy('')
    }
  }

  return (
    <Card title="语音合成 POST /speech/tts" desc="返回 OSS 预签名 URL（https），可直接播放">
      <div className="grid gap-3">
        <Field label="text">
          <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="voiceId（可选）">
            <Select value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
              <option value="">默认</option>
              {VOICES.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="speed（0.5 ~ 2，可选）">
            <Input value={speed} onChange={(e) => setSpeed(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => void synth()} disabled={busy !== '' || !text.trim()}>
            {busy === 'tts' ? <Spinner /> : null} 合成并播放
          </Btn>
          {result ? (
            <>
              <Btn variant="ghost" onClick={() => void playAudio(result.audioUrl).catch((e) => toast('err', errText(e)))}>
                重新播放
              </Btn>
              <a
                className="inline-flex items-center rounded-md border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700/70"
                href={result.audioUrl}
                target="_blank"
                rel="noreferrer"
              >
                在新标签打开音频
              </a>
              <Btn variant="soft" onClick={() => void checkDownload()} disabled={busy === 'dl' || !result.audioId}>
                {busy === 'dl' ? <Spinner /> : null} 测试 GET /speech/audio/{result.audioId}
              </Btn>
            </>
          ) : null}
        </div>
        {downloadInfo ? <p className="text-xs text-slate-400">{downloadInfo}</p> : null}
        {result ? <Json value={result} /> : null}
      </div>
    </Card>
  )
}
