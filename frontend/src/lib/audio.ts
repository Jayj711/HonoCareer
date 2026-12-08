/**
 * 录音 → 16kHz 单声道 PCM（小端 Int16）。
 *
 * 为什么不用 MediaRecorder：它产出 webm/opus，而阿里云 NLS 一句话识别
 * 未收到 format 参数时按 16k PCM 解析，webm 会被判为无效音频。
 * 这里用 WebAudio 取原始采样再线性重采样到 16000Hz。
 */
export interface PcmRecorder {
  /** 停止并返回 PCM（Int16 小端）Blob */
  stop: () => Promise<Blob>
  /** 丢弃当前录音 */
  cancel: () => void
}

const TARGET_RATE = 16000

function toInt16(input: Float32Array, srcRate: number): ArrayBuffer {
  const ratio = srcRate / TARGET_RATE
  const outLen = Math.max(1, Math.floor(input.length / ratio))
  const out = new Int16Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio
    const i0 = Math.floor(pos)
    const i1 = Math.min(i0 + 1, input.length - 1)
    const frac = pos - i0
    const sample = input[i0] * (1 - frac) + input[i1] * frac
    const clipped = Math.max(-1, Math.min(1, sample))
    out[i] = clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff
  }
  return out.buffer as ArrayBuffer
}

export async function startPcmRecorder(): Promise<PcmRecorder> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前浏览器不支持麦克风采集（需 https 或 localhost）')
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const Ctx: typeof AudioContext =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new Ctx()
  await ctx.resume()
  const srcRate = ctx.sampleRate
  const source = ctx.createMediaStreamSource(stream)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const silent = ctx.createGain()
  silent.gain.value = 0

  const chunks: Float32Array[] = []
  processor.onaudioprocess = (e) => {
    // 必须拷贝，inputBuffer 每个回调会被复用
    chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
  }
  source.connect(processor)
  processor.connect(silent)
  silent.connect(ctx.destination)

  let closed = false
  const cleanup = () => {
    if (closed) return
    closed = true
    processor.onaudioprocess = null
    try {
      source.disconnect()
      processor.disconnect()
      silent.disconnect()
    } catch {
      /* 已断开 */
    }
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close().catch(() => undefined)
  }

  return {
    async stop() {
      cleanup()
      const total = chunks.reduce((n, c) => n + c.length, 0)
      const merged = new Float32Array(total)
      let offset = 0
      for (const c of chunks) {
        merged.set(c, offset)
        offset += c.length
      }
      return new Blob([toInt16(merged, srcRate)], { type: 'application/octet-stream' })
    },
    cancel() {
      cleanup()
    },
  }
}

/** 播放 TTS 音频（返回 Promise 以便页面展示播放状态）。 */
export function playAudio(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio(url)
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('音频播放失败'))
    void audio.play().catch(reject)
  })
}
