/** 手動建議與字幕翻譯各自遵守端點的冷卻時間。只排入已定稿的句子。 */
export const suggestionLabels = {
  reply: '怎麼回',
  'follow-up': '建議追問',
  risks: '找風險',
  explain: '白話解釋',
  'reply-en': '英文回答',
  closing: '會末檢查',
} as const
export type Suggestion = keyof typeof suggestionLabels
export type Translation = 'translate-zh' | 'translate-en'
export type CaptionDisplay = 'original' | 'bilingual' | 'translated'
export type Assist = (meetingId: string, mode: Suggestion | Translation, text: string) => Promise<string>
export interface AssistantState {
  translation: Translation | null
  translations: Record<number, string>
  translationError: string | null
  suggestion: { mode: Suggestion; busy: boolean; text?: string; error?: string } | null
}

type Caption = { id: number; text: string; retry?: boolean }
const REQUEST_GAP = 2300
const BATCH_DELAY = 750
const MAX_CHARS = 12000
const BATCH_SIZE = 8
const MAX_WAITING = 32

export class LiveAssistant {
  private readonly request: Assist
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

  constructor(meetingId: string, request: Assist, update: (update: Partial<AssistantState>) => void) {
    this.meetingId = meetingId
    this.request = request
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

  suggest(mode: Suggestion, text: string): void {
    if (this.stopped) return
    this.update({ suggestion: { mode, busy: true } })
    this.suggestionTimer = setTimeout(() => {
      this.nextSuggestionAt = Date.now() + REQUEST_GAP
      void this.runSuggestion(mode, text.slice(-MAX_CHARS))
    }, Math.max(0, this.nextSuggestionAt - Date.now()))
  }

  private async runSuggestion(mode: Suggestion, text: string): Promise<void> {
    try {
      const answer = (await this.request(this.meetingId, mode, text)).trim()
      if (!answer) throw new Error()
      if (!this.stopped) this.update({ suggestion: { mode, busy: false, text: answer } })
    } catch {
      if (!this.stopped) this.update({ suggestion: { mode, busy: false, error: '暫時無法產生建議，請稍後重試。' } })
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
