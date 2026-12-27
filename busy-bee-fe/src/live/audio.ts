// 即時會議音訊（F-LIVE）：分頁＋麥克風，或單獨使用麥克風。
import { flushRecorder, stopRecorder } from '../recording/mediaRecorder'

export type AudioMode = 'tab' | 'mic'

/** 音訊來源：remote 為遠端講者（如 Meet 分頁），local 為自己的麥克風（被拒時為 null）。 */
export interface AudioSource {
  readonly remote: MediaStream | null
  readonly local: MediaStream | null
  readonly desktop?: boolean
  start(): Promise<void>
  /** 來源結束（使用者停止分享、分頁關閉）。 */
  onEnded(cb: () => void): void
  /** 麥克風音軌中斷（藍牙耳機斷線、拔除裝置、系統收回權限）。 */
  onLocalEnded?(cb: () => void): void
  /** 重新取得麥克風，取代原本的 local 並回傳新串流。 */
  reconnectMic?(): Promise<MediaStream>
  stop(): void
}

const MIC_CONSTRAINTS: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true } }

/** 分享時沒勾「分享分頁音訊」。 */
export class NoTabAudioError extends Error {
  constructor(systemAudio = false) {
    super(systemAudio
      ? '沒有取得分享的音訊。若瀏覽器或系統不支援桌面音訊，請改選分頁並勾選「分享分頁音訊」，或改用僅麥克風。'
      : '沒有取得分頁音訊，請重新分享並勾選「分享分頁音訊」，或改用僅麥克風。')
  }
}

/** 即時會議至少需要一個可用的音訊來源。 */
export function isLiveSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' && typeof MediaRecorder !== 'undefined' &&
    (supportsTabAudio() || typeof navigator.mediaDevices?.getUserMedia === 'function')
}

export function supportsTabAudio(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
    !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

/** 分頁模式的麥克風權限可選。單路模式則必須取得麥克風。 */
export class MeetTabSource implements AudioSource {
  remote: MediaStream | null = null
  local: MediaStream | null = null
  micDenied = false
  desktop = false
  private endedCbs: (() => void)[] = []
  private localEndedCbs: (() => void)[] = []
  private readonly mode: AudioMode
  private readonly includeMic: boolean
  private readonly systemAudio: boolean
  private stopped = false

  constructor(mode: AudioMode = 'tab', includeMic = true, systemAudio = false) {
    this.mode = mode
    this.includeMic = includeMic
    this.systemAudio = systemAudio
  }

  async start(): Promise<void> {
    if (this.mode === 'mic') {
      try {
        this.local = await this.openMic()
      } catch {
        throw new Error('無法取得麥克風。請允許麥克風權限，並確認沒有其他通話占用。')
      }
      return
    }
    let display: MediaStream
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
        // Chrome 專屬選項：預設選分頁、不列出 busy-bee 自己
        ...({
          preferCurrentTab: false,
          selfBrowserSurface: 'exclude',
          surfaceSwitching: 'exclude',
          systemAudio: this.systemAudio ? 'include' : 'exclude',
        } as object),
      })
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')) {
        throw new Error('已取消分享或沒有權限。請重新選擇分頁，或改用僅麥克風。')
      }
      throw new Error('無法取得分享的分頁。請檢查瀏覽器與系統權限，或改用僅麥克風。')
    }
    this.checkActive(display)
    const surface = display.getVideoTracks()[0]?.getSettings?.().displaySurface
    // 只要音訊；影像軌立刻停掉（不錄畫面）
    display.getVideoTracks().forEach((t) => {
      t.stop()
      display.removeTrack(t)
    })
    const tabAudio = display.getAudioTracks()[0]
    if (!tabAudio || tabAudio.readyState === 'ended') {
      display.getTracks().forEach((t) => t.stop())
      throw new NoTabAudioError(this.systemAudio)
    }
    if (surface === 'monitor' || surface === 'window') {
      if (!this.systemAudio) {
        display.getTracks().forEach((t) => t.stop())
        throw new Error('請選擇瀏覽器分頁，或先允許分享桌面系統音訊。')
      }
      this.desktop = true
    }
    tabAudio.addEventListener('ended', () => this.endedCbs.forEach((cb) => cb()))
    this.remote = display

    if (this.includeMic) {
      try {
        this.local = await this.openMic()
      } catch {
        this.local = null
        this.micDenied = true
      }
    }
    if (this.stopped || display.getAudioTracks()[0]?.readyState === 'ended') {
      this.stop()
      throw new Error('分享已中斷，請重新選擇音訊來源。')
    }
  }

  onEnded(cb: () => void): void {
    this.endedCbs.push(cb)
  }

  onLocalEnded(cb: () => void): void {
    this.localEndedCbs.push(cb)
  }

  async reconnectMic(): Promise<MediaStream> {
    const stream = await this.openMic()
    this.local?.getTracks().forEach((t) => t.stop())
    this.local = stream
    this.micDenied = false
    return stream
  }

  private async openMic(): Promise<MediaStream> {
    const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS)
    this.checkActive(stream)
    const track = stream.getAudioTracks()[0]
    if (!track || track.readyState === 'ended') {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('找不到麥克風音軌')
    }
    track.addEventListener('ended', () => {
      if (this.local === stream) this.localEndedCbs.forEach((cb) => cb())
    })
    return stream
  }

  /** 瀏覽器權限對話框無法主動取消。若關閉頁面後才授權，立即釋放，不再要求下一項權限。 */
  private checkActive(stream: MediaStream): void {
    if (!this.stopped) return
    stream.getTracks().forEach((t) => t.stop())
    throw new Error('已停止收音。')
  }

  stop(): void {
    this.stopped = true
    this.endedCbs = []
    this.localEndedCbs = []
    this.remote?.getTracks().forEach((t) => t.stop())
    this.local?.getTracks().forEach((t) => t.stop())
  }
}

/** Float32 [-1, 1] → 16-bit little-endian PCM（Deepgram linear16）。 */
export function floatTo16BitPCM(input: Float32Array): ArrayBuffer {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]))
    out[i] = s < 0 ? s * 0x8000 : Math.round(s * 0x7fff)
  }
  return out.buffer
}

// AudioWorklet：累積 2048 個樣本（16kHz 約 128ms）後送回主執行緒。
const PCM_WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i]
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0 }
      }
    }
    return true
  }
}
registerProcessor('pcm-capture', PcmCapture)
`

export interface PcmCapture {
  stop(): void
  resume?(): void
  /** AudioContext 狀態（running / suspended / closed），診斷無聲用。 */
  contextState(): string
}

/** 以指定取樣率擷取單聲道 PCM（AudioContext 自動重新取樣），每約 128ms 回呼一次。 */
export async function startPcmCapture(
  stream: MediaStream,
  sampleRate: number,
  onFrame: (pcm: ArrayBuffer) => void,
  signal?: AbortSignal,
): Promise<PcmCapture> {
  signal?.throwIfAborted()
  const ctx = new AudioContext({ sampleRate })
  const cancel = () => { void ctx.close().catch(() => {}) }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    await ctx.resume()
    signal?.throwIfAborted()
    const url = URL.createObjectURL(new Blob([PCM_WORKLET], { type: 'application/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    signal?.throwIfAborted()
    const src = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, 'pcm-capture', { channelCount: 1, channelCountMode: 'explicit' })
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onFrame(floatTo16BitPCM(e.data))
    src.connect(node)
    return {
      resume: () => resumeContext(ctx),
      stop() {
        node.port.onmessage = null
        src.disconnect()
        node.disconnect()
        void ctx.close()
      },
      contextState: () => ctx.state,
    }
  } catch (error) {
    if (!signal?.aborted) cancel()
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

/** 人聲錄音位元率（與一般錄音相同，見 useRecorder）。 */
const AUDIO_BITS_PER_SECOND = 32_000
/** 每 10 秒切一塊寫入本機備份。 */
const CHUNK_MS = 10_000

export interface MixedRecorder {
  mimeType: string
  flush?(): void
  resume?(): void
  interrupted?(): boolean
  /** 停止並等最後一塊資料送出。 */
  stop(): Promise<void>
  /** 目前混音（實際錄進檔案的聲音）的峰值振幅 0–1；偵測「錄到的是靜音」用。 */
  peak(): number
  /** 原始音軌的振幅，與是否開啟這一路的即時辨識無關。 */
  streamPeak(stream: MediaStream): number
  /** AudioContext 狀態，診斷無聲用。 */
  contextState(): string
  /** 錄音中加入一路音訊（如麥克風斷線後重新取得的串流）。 */
  addStream(stream: MediaStream): void
}

export function pickRecorderMime(): string {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return 'audio/webm'
}

/** onChunk 為 null 時僅量測音量，不建立 MediaRecorder、不產生錄音。 */
export function startMixedRecorder(streams: MediaStream[], onChunk: ((blob: Blob) => void) | null): MixedRecorder {
  const ctx = new AudioContext()
  try {
    return connectAudio(ctx, streams, onChunk)
  } catch (error) {
    void ctx.close()
    throw error
  }
}

function resumeContext(ctx: AudioContext) {
  if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {})
}

function connectAudio(ctx: AudioContext, streams: MediaStream[], onChunk: ((blob: Blob) => void) | null): MixedRecorder {
  void ctx.resume().catch(() => {}) // 若無法啟動，由 15 秒靜音偵測提示。
  const dest = ctx.createMediaStreamDestination()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 2048
  const samples = new Float32Array(analyser.fftSize)
  const peak = (node: AnalyserNode) => {
    node.getFloatTimeDomainData(samples)
    let max = 0
    for (const v of samples) max = Math.max(max, Math.abs(v))
    return max
  }
  const meters = new Map<MediaStream, AnalyserNode>()
  const connect = (s: MediaStream) => {
    const src = ctx.createMediaStreamSource(s)
    src.connect(dest)
    src.connect(analyser)
    const meter = ctx.createAnalyser()
    meter.fftSize = analyser.fftSize
    src.connect(meter)
    meters.set(s, meter)
    return src
  }
  const sources = new Map(streams.map((stream) => [stream, connect(stream)]))
  const mimeType = pickRecorderMime()
  let recorder: MediaRecorder | undefined
  let interrupted = false
  if (onChunk) {
    recorder = new MediaRecorder(dest.stream, { mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
    recorder.onerror = recorder.onstop = () => { interrupted = true }
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) onChunk(e.data)
    }
    recorder.start(CHUNK_MS)
  }
  return {
    mimeType,
    flush: () => flushRecorder(recorder),
    resume: () => resumeContext(ctx),
    interrupted: () => interrupted || recorder?.state === 'inactive',
    peak: () => peak(analyser),
    streamPeak: (s) => {
      const meter = meters.get(s)
      return meter ? peak(meter) : 0
    },
    contextState: () => ctx.state,
    addStream: (s) => {
      // 麥克風重連後移除已結束的舊音軌和量測節點。
      for (const [stream, node] of sources) {
        if (stream.active !== false) continue
        node.disconnect()
        sources.delete(stream)
        meters.delete(stream)
      }
      sources.set(s, connect(s))
    },
    stop: async () => {
      if (recorder) {
        await stopRecorder(recorder)
        recorder.ondataavailable = null
      }
      sources.forEach((s) => s.disconnect())
      sources.clear()
      meters.clear()
      void ctx.close()
    },
  }
}
