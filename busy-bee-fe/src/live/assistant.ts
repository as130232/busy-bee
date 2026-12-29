import { ApiError } from '../services/api/client'

/** 手動建議與字幕翻譯各自遵守端點的冷卻時間。只排入已定稿的句子。 */
export const suggestionLabels = {
  reply: '怎麼回',
  'follow-up': '建議追問',
  risks: '找風險',
  explain: '白話解釋',
  closing: '會末檢查',
} as const
export type Suggestion = keyof typeof suggestionLabels
/** 「怎麼回」的語氣；一般語氣不帶 tone。 */
export const toneLabels = { formal: '正式', casual: '輕鬆', decline: '婉拒', stall: '爭取時間' } as const
export type Tone = keyof typeof toneLabels
/** 回覆語言跟著辨識語言：英文會議回英文並附繁中翻譯。 */
export type ReplyLang = 'zh' | 'en'
export interface ReplyOptions { replyLang?: ReplyLang; tone?: Tone }
/** 英文回覆的格式為「英文\n\n中文：翻譯」；切不到就整段照原樣顯示。 */
export function splitReply(text: string): { main: string; translation?: string } {
  const i = text.indexOf('\n中文：')
  if (i < 0) return { main: text }
  return { main: text.slice(0, i).trim(), translation: text.slice(i + 1 + '中文：'.length).trim() }
}

export type Translation = 'translate-zh' | 'translate-en'
export type CaptionDisplay = 'original' | 'bilingual' | 'translated'
/** 一次回傳；reply 才會帶 options。 */
export type Assist = (meetingId: string, mode: Suggestion | Translation, text: string, options?: ReplyOptions) => Promise<string>
/** 建議串流：每段文字呼叫 onChunk，回傳完整內容。 */
export type AssistStream = (meetingId: string, mode: Suggestion, text: string, options: ReplyOptions | undefined, onChunk: (t: string) => void) => Promise<string>
export interface AssistantState {
  translation: Translation | null
  translations: Record<number, string>
  translationError: string | null
  suggestion: { mode: Suggestion; tone?: Tone; busy: boolean; text?: string; error?: string } | null
}

type Caption = { id: number; text: string; retry?: boolean }
const REQUEST_GAP = 2300
const BATCH_DELAY = 400
const MAX_CHARS = 12000
/** 「怎麼回」只需要最近的對話；送少一點，回得更快。 */
const REPLY_CHARS = 3000
const BATCH_SIZE = 8
const MAX_WAITING = 32

export class LiveAssistant {
  private readonly request: Assist
  private readonly stream?: AssistStream
  private readonly meetingId: string
  private readonly update: (update: Partial<AssistantState>) => void
  private target: Translation | null = null
  private cachedTarget: Translation | null = null
  private version = 0
  private stopped = false
  private queue: Caption[] = []
  private suggestionTimer?: ReturnType<typeof setTimeout>
  private nextSuggestionAt = 0
  private translations: Record<number, string> = {}
  private nextAt = 0
  private timer?: ReturnType<typeof setTimeout>
  private busy = false

  constructor(meetingId: string, request: Assist, update: (update: Partial<AssistantState>) => void, stream?: AssistStream) {
    this.meetingId = meetingId
    this.request = request
    this.stream = stream
    this.update = update
  }

  setTranslation(target: Translation | null): void {
    if (this.stopped || target === this.target) return
    this.version++
    clearTimeout(this.timer)
    this.timer = undefined
    this.queue = []
    this.target = target
    // 原文模式停止送出新句子。重新開啟同一語言時可直接顯示已完成的譯文。
    if (target && target !== this.cachedTarget) {
      this.cachedTarget = target
      this.translations = {}
    }
    this.update({ translation: target, translations: target ? this.translations : {}, translationError: null })
  }

  enqueue(id: number, text: string): void {
    if (!this.target || this.stopped) return
    const line = text.replace(/[\r\n]+/g, ' ').trim()
    if (!line) return
    if (line.length > MAX_CHARS) {
      this.update({ translationError: '這句太長，暫時只顯示原文。' })
      return
    }
    if (this.queue.length >= MAX_WAITING) {
      this.queue.shift()
      this.update({ translationError: '翻譯進度落後，先翻譯最近的字幕。' })
    }
    this.queue.push({ id, text: line })
    this.schedule()
  }

  suggest(mode: Suggestion, text: string, options?: ReplyOptions): void {
    if (this.stopped) return
    const tone = options?.tone
    this.update({ suggestion: { mode, tone, busy: true } })
    clearTimeout(this.suggestionTimer)
    this.suggestionTimer = setTimeout(() => {
      this.nextSuggestionAt = Date.now() + REQUEST_GAP
      void this.runSuggestion(mode, text.slice(mode === 'reply' ? -REPLY_CHARS : -MAX_CHARS), mode === 'reply' ? options : undefined)
    }, Math.max(0, this.nextSuggestionAt - Date.now()))
  }

  private async runSuggestion(mode: Suggestion, text: string, options?: ReplyOptions): Promise<void> {
    const tone = options?.tone
    let streamed = ''
    try {
      let answer = ''
      if (this.stream) {
        try {
          answer = await this.stream(this.meetingId, mode, text, options, (chunk) => {
            streamed += chunk
            if (!this.stopped) this.update({ suggestion: { mode, tone, busy: true, text: streamed } })
          })
        } catch (e) {
          // 已經顯示部分內容就不重送（避免重複計費與畫面跳動）；完全沒收到、且不是請求本身被拒（限流、參數）才退回一次回傳。
          const rejected = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 404
          if (streamed || rejected) throw e
        }
      }
      if (!answer.trim()) answer = options ? await this.request(this.meetingId, mode, text, options) : await this.request(this.meetingId, mode, text)
      answer = answer.trim()
      if (!answer) throw new Error()
      if (!this.stopped) this.update({ suggestion: { mode, tone, busy: false, text: answer } })
    } catch {
      if (!this.stopped) {
        this.update({ suggestion: { mode, tone, busy: false, text: streamed || undefined, error: streamed ? '建議產生中斷，以上為部分內容。' : '暫時無法產生建議，請稍後重試。' } })
      }
    }
  }

  stop(): void {
    this.stopped = true
    this.version++
    clearTimeout(this.timer)
    clearTimeout(this.suggestionTimer)
    this.queue = []
  }

  private schedule(): void {
    if (this.stopped || this.busy || this.timer || !this.queue.length) return
    const delay = Math.max(this.nextAt - Date.now(), BATCH_DELAY)
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.stopped || !this.target || !this.queue.length) return
      this.busy = true
      this.nextAt = Date.now() + REQUEST_GAP
      void this.translate(this.target, this.version).finally(() => {
        this.busy = false
        this.schedule()
      })
    }, delay)
  }

  private async translate(target: Translation, version: number): Promise<void> {
    const batch: Caption[] = []
    let size = 0
    for (const line of this.queue) {
      if (batch.length && (line.retry || batch[0].retry || size + line.text.length > MAX_CHARS)) break
      batch.push(line)
      size += line.text.length + 1
      if (batch.length === BATCH_SIZE) break
    }
    this.queue.splice(0, batch.length)
    try {
      const response = await this.request(this.meetingId, target, batch.map((l) => l.text).join('\n'))
      if (version !== this.version) return
      const lines = response.trim().split(/\r?\n/).map((s) => s.trim())
      // 行數不符時絕不猜對應關係。單句重試一次，仍失敗則保留原文並繼續下一批。
      if (lines.length !== batch.length || lines.some((s) => !s)) throw new Error()
      this.translations = { ...this.translations }
      batch.forEach((line, i) => { this.translations[line.id] = lines[i] })
      this.update({ translations: this.translations, translationError: null })
    } catch {
      if (version !== this.version) return
      const retry = !batch[0].retry
      if (retry) this.queue.unshift(...batch.map((line) => ({ ...line, retry: true })))
      this.update({ translationError: retry ? '翻譯暫時中斷，正在重試。' : '部分字幕無法翻譯，保留原文並繼續。' })
    }
  }
}
