// 即時會議 session（F-LIVE）：串起音訊來源、Deepgram 即時辨識、即時重點、會議中提問、
// 錄音本機備份與結束上傳。不依賴 React（useLiveSession 以 useSyncExternalStore 訂閱），依賴皆可注入測試。
import { AudioParts } from '../recording/audioParts'
import type {
  addMeetingContextFile,
  addMeetingContextText,
  askLive,
  completeUpload,
  deleteMeeting,
  finishLive,
  getLiveToken,
  Language,
  LiveAudioDiagnostics,
  LiveNotes,
  LiveQA,
  LiveSummary,
  LiveUsage,
  MeetingContext,
  Scenario,
  sendLiveHeartbeat,
  startLiveMeeting,
  updateLiveNotes,
} from '../services/api/client'
import { formatClock } from '../utils/format'
import { LiveAssistant, type Assist, type AssistantState, type AssistStream, type Suggestion, type Tone, type Translation } from './assistant'
import type { AudioMode, AudioSource, MixedRecorder, PcmCapture } from './audio'
import { NotesScheduler } from './notesScheduler'
import type { StoredSession, SessionMeta } from './recordingStore'
import type { TranscriberOptions, TranscriberState } from './transcriber'

/** Deepgram 串流取樣率（16kHz 單聲道 16-bit，約 32KB/s）。 */
export const SAMPLE_RATE = 16000
const HEARTBEAT_MS = 5 * 60_000
const NOTES_INTERVAL_MS = 90_000
const NOTES_MIN_CHARS = 200
const NOTES_MANUAL_GAP_MS = 15_000
/** 每秒量一次錄音峰值；連續 SILENCE_WARN_MS 都低於門檻視為「錄不到聲音」。 */
const SILENCE_CHECK_MS = 1000
const SILENCE_WARN_MS = 15_000
/** 約 -66 dBFS：麥克風底噪（含瀏覽器降噪後）通常仍高於此；只有真正的數位靜音（如音訊未啟動）會低於。 */
const SILENCE_PEAK = 0.0005

export type Who = 'remote' | 'local'

export interface TranscriptLine {
  id: number
  /** 收到 final 結果的時間（epoch ms）。 */
  at: number
  who: Who
  text: string
  /** 斷線缺漏提示列（不送給 AI）。 */
  gap?: boolean
}

export type SessionPhase = 'idle' | 'starting' | 'live' | 'finishing' | 'uploading' | 'done' | 'error'
export type ChannelState = TranscriberState | 'off'

export interface SessionState extends AssistantState {
  phase: SessionPhase
  mode: AudioMode
  desktop: boolean
  temporary: boolean
  language: Language
  meetingId: string | null
  startedAt: number | null
  lines: TranscriptLine[]
  interim: Record<Who, string>
  notes: LiveSummary
  notesBusy: boolean
  notesError: string | null
  notesUpdatedAt: number | null
  qa: LiveQA[]
  asking: boolean
  askError: string | null
  remoteState: ChannelState
  localState: ChannelState
  usage: LiveUsage | null
  /** 額度用完或連線放棄：即時辨識已停，錄音照常。 */
  liveDisabled: boolean
  micDenied: boolean
  /** 麥克風音軌中途中斷：錄音收不到自己的聲音，需重新連接。 */
  micEnded: boolean
  micReconnecting: boolean
  micError: string | null
  /** 錄音持續收不到任何聲音（分享的分頁沒聲音、麥克風無訊號或瀏覽器音訊未啟動）。 */
  noAudio: boolean
  recordingInterrupted: boolean
  recordingEmpty: boolean
  backupFailed: boolean
  /** 使用者停止分享 / Meet 分頁關閉。 */
  sourceEnded: boolean
  contexts: MeetingContext[]
  contextBusy: boolean
  contextError: string | null
  uploadPercent: number
  error: string | null
}

export type ContextInput = File | { title?: string; text: string }

export interface StartInput {
  title: string
  scenario: Scenario
  language: Language
  micTranscription: boolean
  mode?: AudioMode
  systemAudio?: boolean
  temporary?: boolean
  projectId?: string
  scheduledMeetingId?: string
  contexts: ContextInput[]
}

interface TranscriberLike {
  start(): Promise<void>
  push(frame: ArrayBuffer): void
  reconnect(): Promise<void>
  stop(): void
}

interface StoreLike {
  begin(meta: SessionMeta): Promise<void>
  saveNotes(meetingId: string, notes: LiveNotes): Promise<void>
  appendChunk(meetingId: string, blob: Blob): Promise<void>
  getRecording(meetingId: string): Promise<Blob | null>
  remove(meetingId: string): Promise<void>
  list(): Promise<StoredSession[]>
}

export interface SessionDeps {
  ownerId: string
  getIdToken: () => Promise<string>
  api: {
    startLiveMeeting: typeof startLiveMeeting
    getLiveToken: typeof getLiveToken
    sendLiveHeartbeat: typeof sendLiveHeartbeat
    updateLiveNotes: typeof updateLiveNotes
    askLive: typeof askLive
    deleteMeeting: typeof deleteMeeting
    finishLive: typeof finishLive
    completeUpload: typeof completeUpload
    addMeetingContextText: typeof addMeetingContextText
    addMeetingContextFile: typeof addMeetingContextFile
  }
  assist: Assist
  /** 建議串流；未提供時只用一次回傳。 */
  assistStream?: AssistStream
  createSource: (mode: AudioMode, includeMic: boolean, systemAudio: boolean) => AudioSource & { micDenied?: boolean }
  startPcm: (stream: MediaStream, sampleRate: number, onFrame: (pcm: ArrayBuffer) => void, signal: AbortSignal) => Promise<PcmCapture>
  startRecorder: (streams: MediaStream[], onChunk: ((blob: Blob) => void) | null) => MixedRecorder
  createTranscriber: (opts: TranscriberOptions) => TranscriberLike
  store: StoreLike
  upload: (url: string, headers: Record<string, string>, blob: Blob, onProgress: (p: number) => void) => Promise<void>
}

function hhmm(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 送給 AI 的逐字稿格式：每行「[HH:MM] 對方/我: 內容」（略過斷線提示列）。 */
export function formatTranscript(lines: TranscriptLine[], mode: AudioMode = 'tab'): string {
  return lines
    .filter((l) => !l.gap)
    .map((l) => `[${hhmm(l.at)}] ${mode === 'mic' ? '現場' : l.who === 'remote' ? '對方' : '我'}: ${l.text}`)
    .join('\n')
}

function message(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

const initialState: SessionState = {
  phase: 'idle',
  mode: 'tab',
  desktop: false,
  temporary: false,
  language: 'zh-TW',
  translation: null,
  translations: {},
  translationError: null,
  suggestion: null,
  meetingId: null,
  startedAt: null,
  lines: [],
  interim: { remote: '', local: '' },
  notes: { current: '', points: [] },
  notesBusy: false,
  notesError: null,
  notesUpdatedAt: null,
  qa: [],
  asking: false,
  askError: null,
  remoteState: 'off',
  localState: 'off',
  usage: null,
  liveDisabled: false,
  micDenied: false,
  micEnded: false,
  micReconnecting: false,
  micError: null,
  noAudio: false,
  recordingInterrupted: false,
  recordingEmpty: false,
  backupFailed: false,
  sourceEnded: false,
  contexts: [],
  contextBusy: false,
  contextError: null,
  uploadPercent: 0,
  error: null,
}

export class LiveSession {
  private state: SessionState = initialState
  private listeners = new Set<() => void>()
  private source: (AudioSource & { micDenied?: boolean }) | null = null
  private transcribers: Partial<Record<Who, TranscriberLike>> = {}
  private captures: PcmCapture[] = []
  private channelCaptures: Partial<Record<Who, PcmCapture>> = {}
  private pendingCaptures: Partial<Record<Who, AbortController>> = {}
  private recorder: MixedRecorder | null = null
  private assistant: LiveAssistant | null = null
  /** 會議中手動切換的辨識語言；未切換時沿用會議設定。 */
  private sttLanguage: 'zh-TW' | 'en-US' | undefined
  private transcribeMic = false
  private audio = new AudioParts()
  private backupWrites: Promise<void> = Promise.resolve()
  private backupReady = false
  private pendingAudioWrites = 0
  private audioBackupFailed = false
  private mimeType = 'audio/webm'
  private scheduler: NotesScheduler | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | undefined
  private notesCursor = 0
  private lineSeq = 0
  /** 即時辨識連線中的累計毫秒（心跳回報用）。 */
  private openSince: number | null = null
  private openAccumMs = 0
  private silenceTimer: ReturnType<typeof setInterval> | undefined
  private lastSoundAt = 0
  private pcmFrames = 0
  private diagnosticsSent = false
  private micDiagnosticsSent = false
  private readonly deps: SessionDeps

  constructor(deps: SessionDeps) {
    this.deps = deps
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): SessionState => this.state

  private set(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((l) => l())
  }

  async start(input: StartInput): Promise<void> {
    if (this.state.phase !== 'idle') return
    if (input.temporary && input.scheduledMeetingId) {
      this.set({ error: '排程會議需保留原始紀錄，無法使用僅即時輔助模式。' })
      return
    }
    const mode = input.mode ?? 'tab'
    const temporary = input.temporary ?? false
    this.transcribeMic = mode === 'mic' || input.micTranscription
    this.audio = new AudioParts()
    this.sttLanguage = undefined
    this.set({ ...initialState, phase: 'starting', mode, temporary, language: input.language })
    const includeMic = !temporary || this.transcribeMic
    const source = this.deps.createSource(mode, includeMic, mode === 'tab' && input.systemAudio === true)
    this.source = source
    try {
      await source.start() // 先取得音訊，成功才建立紀錄
      if (this.source !== source) {
        source.stop()
        return
      }
    } catch (e) {
      source.stop()
      this.source = null
      this.set({ phase: 'idle', error: message(e, '無法取得會議音訊') })
      return
    }
    source.onEnded(() => {
      this.set({ sourceEnded: true })
      this.stopChannel('remote')
    })
    source.onLocalEnded?.(() => this.onMicEnded())

    const streams = [mode === 'tab' ? source.remote : null, includeMic ? source.local : null]
      .filter((s): s is MediaStream => s !== null)
    let meetingId: string
    const startedAt = Date.now()
    try {
      if (!streams.length) throw new Error('找不到音訊來源')
      this.recorder = this.deps.startRecorder(streams, temporary ? null : (b) => this.onChunk(b))
      this.mimeType = this.recorder.mimeType
      const idToken = await this.deps.getIdToken()
      if (this.source !== source) return
      const { meeting } = await this.deps.api.startLiveMeeting(idToken, {
        title: input.title,
        scenario: input.scenario,
        language: input.language,
        contentType: this.mimeType.split(';')[0],
        scheduledMeetingId: input.scheduledMeetingId,
        ...(input.projectId && { projectId: input.projectId }),
        ...(temporary && { temporary: true }),
      })
      if (this.source !== source) {
        if (temporary) await this.deps.api.deleteMeeting(idToken, meeting.id)
        return
      }
      meetingId = meeting.id
      this.set({ language: meeting.language ?? input.language })
    } catch (e) {
      await this.recorder?.stop()
      this.recorder = null
      this.audio = new AudioParts()
      source.stop()
      this.source = null
      this.set({ phase: 'idle', error: message(e, '開始即時會議失敗') })
      return
    }

    this.assistant = new LiveAssistant(meetingId, this.deps.assist, (patch) => this.set(patch), this.deps.assistStream)
    if (!temporary) {
      this.backupWrites = this.deps.store
        .begin({ ownerId: this.deps.ownerId, meetingId, title: input.title, startedAt, mimeType: this.mimeType })
        .then(() => { this.backupReady = true })
        .catch(() => this.failAudioBackup())
      for (const part of this.audio.parts()) this.queueChunk(meetingId, part)
    }
    this.set({ phase: 'live', meetingId, startedAt, micDenied: source.micDenied ?? false, desktop: !!source.desktop })

    this.scheduler = new NotesScheduler({
      intervalMs: NOTES_INTERVAL_MS,
      minChars: NOTES_MIN_CHARS,
      manualGapMs: NOTES_MANUAL_GAP_MS,
      pendingChars: () => this.pendingText().length,
      run: () => this.runNotes(),
    })
    this.scheduler.start()
    this.heartbeatTimer = setInterval(() => void this.heartbeat(), HEARTBEAT_MS)
    this.lastSoundAt = Date.now()
    this.silenceTimer = setInterval(() => this.checkSilence(), SILENCE_CHECK_MS)

    if (mode === 'tab' && source.remote && !this.state.sourceEnded) await this.startChannel('remote', source.remote)
    if (!this.isLive()) return
    if (this.transcribeMic && source.local && !this.state.micEnded) await this.startChannel('local', source.local)
    if (!this.isLive()) return
    if (input.contexts.length > 0) void this.uploadContexts(input.contexts)
  }

  private isLive(): boolean {
    return this.source !== null && this.state.phase === 'live'
  }

  private async startChannel(who: Who, stream: MediaStream): Promise<void> {
    if (this.state.liveDisabled || this.transcribers[who]) return
    const key = who === 'remote' ? 'remoteState' : 'localState'
    const t = this.deps.createTranscriber({
      sampleRate: SAMPLE_RATE,
      getToken: async () => {
        const tok = await this.deps.api.getLiveToken(await this.deps.getIdToken(), this.state.meetingId!, this.sttLanguage)
        this.set({ usage: tok.usage })
        return tok
      },
      onFinal: (text) => this.appendLine({ who, text }),
      onInterim: (text) => this.set({ interim: { ...this.state.interim, [who]: text } }),
      onGap: (sec) => this.appendLine({ who, text: `（斷線 ${sec} 秒${this.state.temporary ? '' : '，正式版會補上'}）`, gap: true }),
      onState: (s) => {
        this.set({ [key]: s } as Partial<SessionState>)
        this.trackOpen(this.state.remoteState === 'open' || this.state.localState === 'open')
        if (s === 'quota') this.disableLive()
      },
    })
    this.transcribers[who] = t
    const controller = new AbortController()
    this.pendingCaptures[who] = controller
    try {
      const capture = await this.deps.startPcm(stream, SAMPLE_RATE, (f) => {
        this.pcmFrames++
        t.push(f)
      }, controller.signal)
      if (!this.isLive() || this.state.liveDisabled || this.transcribers[who] !== t) {
        capture.stop()
        return
      }
      this.captures.push(capture)
      this.channelCaptures[who] = capture
    } catch {
      if (!controller.signal.aborted) {
        this.stopChannel(who)
        this.set({ [key]: 'failed' } as Partial<SessionState>)
      }
      return
    } finally {
      if (this.pendingCaptures[who] === controller) delete this.pendingCaptures[who]
    }
    await t.start()
  }

  private stopChannel(who: Who): void {
    this.pendingCaptures[who]?.abort()
    delete this.pendingCaptures[who]
    this.transcribers[who]?.stop()
    delete this.transcribers[who]
    const capture = this.channelCaptures[who]
    capture?.stop()
    this.captures = this.captures.filter((c) => c !== capture)
    delete this.channelCaptures[who]
    this.set({ interim: { ...this.state.interim, [who]: '' } })
  }

  /** 任一路辨識連線中即計時，雙路同時開啟也只計一次。 */
  private trackOpen(open: boolean): void {
    if (open) {
      this.openSince ??= Date.now()
    } else if (this.openSince !== null) {
      this.openAccumMs += Date.now() - this.openSince
      this.openSince = null
    }
  }

  private appendLine(line: Omit<TranscriptLine, 'id' | 'at'>): void {
    if (!this.isLive()) return
    this.set({ lines: [...this.state.lines, { ...line, id: ++this.lineSeq, at: Date.now() }] })
    if (!line.gap) this.assistant?.enqueue(this.lineSeq, line.text)
  }

  setTranslation(target: Translation | null): void {
    this.assistant?.setTranslation(target)
  }

  /** 「怎麼回」照目前辨識語言回答：英文會議回英文並附繁中翻譯。 */
  suggest(mode: Suggestion, tone?: Tone): void {
    if (!this.isLive() || this.state.suggestion?.busy) return
    const text = formatTranscript(this.state.lines, this.state.mode)
    if (!text) {
      this.set({ suggestion: { mode, tone, busy: false, error: '等第一句字幕確認後再試。' } })
      return
    }
    if (mode !== 'reply') {
      this.assistant?.suggest(mode, text)
      return
    }
    this.assistant?.suggest(mode, text, { replyLang: this.state.language === 'en-US' ? 'en' : 'zh', ...(tone && { tone }) })
  }

  /** 會議中切換辨識語言：以新語言重新連線，既有字幕保留；只影響本場即時辨識，不寫回會議設定。 */
  async setLanguage(language: 'zh-TW' | 'en-US'): Promise<void> {
    if (!this.isLive() || this.state.language === language) return
    this.sttLanguage = language
    this.set({ language })
    await Promise.all(Object.values(this.transcribers).map((t) => t?.reconnect()))
  }

  /** 只儲存使用者明確標記的原句與錄音時間，絕不寫入 AI 建議或翻譯。 */
  mark(): void {
    if (!this.isLive() || this.state.startedAt === null) return
    const line = this.state.lines.findLast((l) => !l.gap)
    const at = Date.now()
    const time = formatClock((at - this.state.startedAt) / 1000)
    this.addQA({
      question: `使用者標記 · ${time}`,
      answer: line ? `最近一句「${line.text}」` : '此時尚無已確認的字幕。',
      sources: [],
      askedAt: new Date(at).toISOString(),
    })
  }

  level(who: Who): number {
    const stream = this.source?.[who]
    return stream && this.recorder ? this.recorder.streamPeak(stream) : 0
  }

  private onChunk(blob: Blob): void {
    if (this.state.temporary || !blob.size) return
    this.audio.append(blob)
    const id = this.state.meetingId
    if (!id) return // 紀錄建立前的資料，begin 完成後補寫
    this.queueChunk(id, blob)
  }

  private failAudioBackup(): void {
    this.audioBackupFailed = true
    this.set({ backupFailed: true })
  }

  /** 包含建立紀錄前收到的片段。串行轉換、寫入，失敗時只保留可播放的連續前段。 */
  private queueChunk(id: string, blob: Blob): void {
    if (this.audioBackupFailed) return
    this.pendingAudioWrites++
    this.backupWrites = this.backupWrites.then(() => {
      if (!this.audioBackupFailed) return this.deps.store.appendChunk(id, blob)
    }).catch(() => this.failAudioBackup()).finally(() => { this.pendingAudioWrites-- })
  }

  flushAudio(): void {
    if (!this.state.temporary) this.recorder?.flush?.()
  }

  resumeAudio(): void {
    if (!this.isLive()) return
    this.recorder?.resume?.()
    this.captures.forEach((capture) => capture.resume?.())
    if (!this.state.micEnded && this.source?.local?.getAudioTracks?.()[0]?.readyState === 'ended') {
      this.onMicEnded()
    }
    this.checkSilence()
  }

  private pendingText(): string {
    return formatTranscript(this.state.lines.slice(this.notesCursor), this.state.mode)
  }

  private async runNotes(): Promise<void> {
    const upto = this.state.lines.length
    const text = this.pendingText()
    if (!text) return
    this.set({ notesBusy: true })
    try {
      const { notes } = await this.deps.api.updateLiveNotes(
        await this.deps.getIdToken(),
        this.state.meetingId!,
        this.state.notes,
        text,
      )
      if (!this.isLive()) return
      this.notesCursor = upto
      this.set({ notes, notesError: null, notesUpdatedAt: Date.now() })
      this.saveNotes()
    } catch (e) {
      this.set({ notesError: message(e, '更新失敗，稍後重試') })
      throw e
    } finally {
      this.set({ notesBusy: false })
    }
  }

  /** 手動「立即更新」；回傳是否有送出。 */
  async updateNotesNow(): Promise<boolean> {
    return (await this.scheduler?.manual()) ?? false
  }

  async ask(question: string): Promise<void> {
    const q = question.trim()
    if (!q || this.state.asking || !this.state.meetingId || !this.isLive()) return
    this.set({ asking: true, askError: null })
    try {
      const res = await this.deps.api.askLive(await this.deps.getIdToken(), this.state.meetingId, {
        question: q,
        transcript: formatTranscript(this.state.lines, this.state.mode),
        history: this.state.qa.filter((item) => !isMark(item)),
      })
      if (this.isLive()) this.addQA({ question: q, answer: res.answer, sources: res.sources, askedAt: new Date().toISOString() })
    } catch (e) {
      this.set({ askError: message(e, '提問失敗，請重試') })
    } finally {
      this.set({ asking: false })
    }
  }

  private addQA(item: LiveQA): void {
    this.set({ qa: [...this.state.qa, item] })
    this.saveNotes()
  }

  private saveNotes(): void {
    if (this.state.temporary || !this.state.meetingId || !this.isLive()) return
    const id = this.state.meetingId
    // 初始化較慢時取實際寫入當下的快照，以免舊資料晚到而蓋掉新標記。
    const write = () => this.deps.store.saveNotes(id, this.liveNotes()).catch(() => this.set({ backupFailed: true }))
    if (this.backupReady) void write()
    else this.backupWrites = this.backupWrites.then(() => {
      if (this.backupReady) return write()
    })
  }

  /** 會議中新增會前資料；完成後重開辨識套用新術語。 */
  async addContext(input: ContextInput): Promise<void> {
    await this.uploadContexts([input])
  }

  private async uploadContexts(inputs: ContextInput[]): Promise<void> {
    const id = this.state.meetingId
    if (!id) return
    this.set({ contextBusy: true, contextError: null })
    let added = false
    for (const input of inputs) {
      if (!this.isLive()) break
      try {
        const idToken = await this.deps.getIdToken()
        const { context } =
          input instanceof File
            ? await this.deps.api.addMeetingContextFile(idToken, id, input)
            : await this.deps.api.addMeetingContextText(idToken, id, input)
        this.set({ contexts: [...this.state.contexts, context] })
        added = true
      } catch (e) {
        const name = input instanceof File ? input.name : (input.title ?? '貼上的文字')
        this.set({ contextError: `「${name}」${message(e, '新增失敗')}` })
      }
    }
    this.set({ contextBusy: false })
    if (added && this.isLive()) {
      await Promise.all(Object.values(this.transcribers).map((t) => t?.reconnect()))
    }
  }

  /** 麥克風音軌中斷：提醒使用者，並立即回報一次診斷（無聲偵測只在整體靜音時才觸發，會漏掉這種情況）。 */
  private onMicEnded(): void {
    if (this.state.phase !== 'live' && this.state.phase !== 'starting') return
    this.set({ micEnded: true, micError: null })
    this.stopChannel('local')
    if (!this.micDiagnosticsSent && this.state.meetingId) {
      this.micDiagnosticsSent = true
      void this.heartbeat(this.audioDiagnostics(this.recorder?.peak() ?? 0, 'mic_ended'))
    }
  }

  /** 重新取得麥克風：接回錄音；若有開麥克風辨識，一併換掉該路辨識。 */
  async reconnectMic(): Promise<void> {
    const source = this.source
    if (this.state.phase !== 'live' || this.state.micReconnecting || !source?.reconnectMic) return
    this.set({ micReconnecting: true, micError: null })
    try {
      const stream = await source.reconnectMic()
      if (!this.isLive()) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.recorder?.addStream(stream)
      if (this.transcribeMic && !this.state.liveDisabled) {
        this.stopChannel('local')
        await this.startChannel('local', stream)
      }
      this.set({ micEnded: false, micDenied: false })
    } catch (e) {
      this.set({ micError: message(e, '無法重新連接麥克風') })
    } finally {
      this.set({ micReconnecting: false })
    }
  }

  /** 錄音持續靜音時提醒使用者，並把瀏覽器端音訊狀態回報一次給後端日誌（排查用）。 */
  private checkSilence(): void {
    if (!this.state.recordingInterrupted && !this.state.temporary && this.recorder?.interrupted?.()) {
      this.set({ recordingInterrupted: true })
    }
    // iOS 中斷 AudioContext 後，分析器仍可能讀到中斷前的最後一幀。
    const peak = this.recorder?.contextState() === 'running' ? this.recorder.peak() : 0
    const now = Date.now()
    if (peak >= SILENCE_PEAK) {
      this.lastSoundAt = now
      if (this.state.noAudio) this.set({ noAudio: false })
      return
    }
    if (this.state.noAudio || now - this.lastSoundAt < SILENCE_WARN_MS) return
    this.set({ noAudio: true })
    if (!this.diagnosticsSent) {
      this.diagnosticsSent = true
      void this.heartbeat(this.audioDiagnostics(peak, 'no_audio'))
    }
  }

  private audioDiagnostics(peak: number, reason: LiveAudioDiagnostics['reason']): LiveAudioDiagnostics {
    const track = (s: MediaStream | null | undefined) => {
      const t = s?.getAudioTracks?.()[0]
      return t ? `${t.readyState}${t.muted ? '/muted' : ''}${t.enabled ? '' : '/disabled'}` : 'none'
    }
    return {
      reason,
      recorderCtx: this.recorder?.contextState() ?? 'none',
      pcmCtx: this.captures.map((c) => c.contextState()).join(',') || 'none',
      pcmFrames: this.pcmFrames,
      peakDb: peak > 0 ? Math.round(20 * Math.log10(peak)) : -120,
      tabTrack: track(this.source?.remote),
      micTrack: track(this.source?.local),
      micDenied: this.state.micDenied,
    }
  }

  private async heartbeat(diagnostics?: LiveAudioDiagnostics): Promise<void> {
    const id = this.state.meetingId
    if (!id || this.state.liveDisabled) return
    const now = Date.now()
    let ms = this.openAccumMs
    if (this.openSince !== null) {
      ms += now - this.openSince
      this.openSince = now
    }
    this.openAccumMs = 0
    try {
      const idToken = await this.deps.getIdToken()
      const seconds = Math.round(ms / 1000)
      const { usage } = diagnostics
        ? await this.deps.api.sendLiveHeartbeat(idToken, id, seconds, diagnostics)
        : await this.deps.api.sendLiveHeartbeat(idToken, id, seconds)
      this.set({ usage })
      if (usage.overLimit) this.disableLive()
    } catch {
      this.openAccumMs += ms // 下次一併回報
    }
  }

  /** 停止即時辨識與重點更新；錄音照常。 */
  private disableLive(): void {
    if (this.state.liveDisabled) return
    this.set({ liveDisabled: true })
    this.stopLive()
  }

  private stopLive(): void {
    this.scheduler?.stop()
    this.stopChannel('remote')
    this.stopChannel('local')
  }

  private liveNotes(): LiveNotes {
    return { notes: this.state.notes, qa: this.state.qa }
  }

  /** 結束會議：停止辨識與錄音 → 存筆記 → 上傳錄音 → 觸發正式處理 → 清除本機備份。 */
  async finish(): Promise<void> {
    if (this.state.phase !== 'live') return
    this.set({ phase: 'finishing' })
    this.assistant?.stop()
    clearInterval(this.heartbeatTimer)
    clearInterval(this.silenceTimer)
    this.stopLive()
    const stopped = this.recorder?.stop()
    this.recorder = null
    this.source?.stop()
    await Promise.all([stopped, this.heartbeat()])
    await this.finalize()
  }

  async retryUpload(): Promise<void> {
    if (this.state.phase !== 'error' || this.state.recordingEmpty) return
    await this.finalize()
  }

  private async finalize(): Promise<void> {
    const id = this.state.meetingId!
    if (this.state.temporary) {
      this.set({ phase: 'finishing', error: null })
      try {
        await this.deps.api.deleteMeeting(await this.deps.getIdToken(), id)
        this.set({ ...initialState, phase: 'done', temporary: true })
      } catch {
        this.set({ phase: 'error', error: '無法刪除暫存的會議與會前資料。請重試，或回紀錄列表手動刪除。' })
      }
      return
    }
    this.set({ phase: 'uploading', uploadPercent: 0, error: null })
    try {
      const blob = new Blob(this.audio.parts(), { type: this.mimeType })
      if (!blob.size) {
        this.set({ phase: 'error', recordingEmpty: true, error: '沒有收到可上傳的錄音，請檢查麥克風並重新開始會議。' })
        return
      }
      const idToken = await this.deps.getIdToken()
      const { upload } = await this.deps.api.finishLive(idToken, id, this.liveNotes())
      await this.deps.upload(upload.url, upload.headers, blob, (p) => this.set({ uploadPercent: p }))
      await this.deps.api.completeUpload(await this.deps.getIdToken(), id)
      this.audio = new AudioParts()
      await this.backupWrites
      await this.deps.store.remove(id).catch(() => {})
      this.set({ phase: 'done' })
    } catch (e) {
      this.set({
        phase: 'error',
        error: message(e, '上傳失敗，請重試'),
        backupFailed: this.state.backupFailed || this.pendingAudioWrites > 0,
      })
    }
  }

  /** 頁面卸載：停止一切但保留本機備份（可之後救回上傳）。 */
  dispose(): void {
    this.assistant?.stop()
    clearInterval(this.heartbeatTimer)
    clearInterval(this.silenceTimer)
    this.stopLive()
    void this.recorder?.stop()
    this.source?.stop()
    this.source = null
    this.listeners.clear()
  }
}

export function isMark(item: LiveQA): boolean {
  return /^使用者標記 · \d+:\d\d$/.test(item.question) && item.sources.length === 0
}
