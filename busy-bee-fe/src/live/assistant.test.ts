import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveAssistant, splitReply, type AssistantState } from './assistant'

function setup() {
  const request = vi.fn(async (_id: string, _mode: string, text: string) => text.toUpperCase())
  const state: Partial<AssistantState> = {}
  const assistant = new LiveAssistant('meeting', request, (patch) => Object.assign(state, patch))
  assistant.setTranslation('translate-zh')
  return { request, state, assistant }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('LiveAssistant', () => {
  it('短句批次逐行對應，手動建議與翻譯分別遵守兩秒冷卻', async () => {
    const { assistant, request, state } = setup()
    assistant.enqueue(3, 'hello\nthere')
    assistant.enqueue(4, 'world')
    await vi.advanceTimersByTimeAsync(1000)
    expect(request).toHaveBeenCalledExactlyOnceWith('meeting', 'translate-zh', 'hello there\nworld')
    expect(state.translations).toEqual({ 3: 'HELLO THERE', 4: 'WORLD' })
    assistant.enqueue(7, 'wait')
    assistant.suggest('reply', 'a'.repeat(12000) + '最新發言', { replyLang: 'en' })
    await vi.advanceTimersByTimeAsync(1)
    // 怎麼回只送最近 3000 字，並帶回覆語言
    expect(request.mock.calls[1]).toEqual(['meeting', 'reply', 'a'.repeat(2996) + '最新發言', { replyLang: 'en' }])
    assistant.suggest('closing', '檢查')
    await vi.advanceTimersByTimeAsync(1690)
    expect(request).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(20)
    expect(request).toHaveBeenLastCalledWith('meeting', 'translate-zh', 'wait')
    await vi.advanceTimersByTimeAsync(600)
    expect(request).toHaveBeenLastCalledWith('meeting', 'closing', '檢查')
  })

  it('串流逐段顯示，完成後帶語氣；未收到文字就失敗時退回一次回傳', async () => {
    const request = vi.fn(async () => '一次回傳')
    const states: AssistantState['suggestion'][] = []
    let fail = false
    const stream = vi.fn(async (_id: string, _mode: string, _text: string, _opts: unknown, onChunk: (t: string) => void) => {
      if (fail) throw new Error('network')
      onChunk('Sure.')
      onChunk('\n\n中文：好的。')
      return 'Sure.\n\n中文：好的。'
    })
    const assistant = new LiveAssistant('meeting', request, (patch) => { if (patch.suggestion !== undefined) states.push(patch.suggestion) }, stream)
    assistant.suggest('reply', '對方', { replyLang: 'en', tone: 'decline' })
    await vi.advanceTimersByTimeAsync(1)
    expect(stream).toHaveBeenCalledWith('meeting', 'reply', '對方', { replyLang: 'en', tone: 'decline' }, expect.any(Function))
    expect(states.map((s) => s?.text)).toEqual([undefined, 'Sure.', 'Sure.\n\n中文：好的。', 'Sure.\n\n中文：好的。'])
    expect(states.at(-1)).toEqual({ mode: 'reply', tone: 'decline', busy: false, text: 'Sure.\n\n中文：好的。' })
    expect(request).not.toHaveBeenCalled()
    fail = true
    assistant.suggest('risks', '討論')
    await vi.advanceTimersByTimeAsync(2400)
    expect(request).toHaveBeenCalledExactlyOnceWith('meeting', 'risks', '討論')
    expect(states.at(-1)?.text).toBe('一次回傳')
  })

  it('串流中途失敗保留已收到內容，不重送', async () => {
    const request = vi.fn(async () => 'x')
    let last: AssistantState['suggestion'] = null
    const stream = vi.fn(async (_id: string, _m: string, _t: string, _o: unknown, onChunk: (t: string) => void) => {
      onChunk('Let me')
      throw new Error('cut')
    })
    const assistant = new LiveAssistant('meeting', request, (patch) => { if (patch.suggestion !== undefined) last = patch.suggestion }, stream)
    assistant.suggest('reply', '對方')
    await vi.advanceTimersByTimeAsync(1)
    expect(request).not.toHaveBeenCalled()
    expect(last).toMatchObject({ busy: false, text: 'Let me', error: expect.stringContaining('部分內容') })
  })

  it('翻譯行數不符時不錯位，逐句重試後恢復', async () => {
    const { assistant, request, state } = setup()
    request.mockResolvedValueOnce('兩句合併')
    assistant.enqueue(1, 'first')
    assistant.enqueue(2, 'second')
    await vi.advanceTimersByTimeAsync(1000)
    expect(state.translationError).toContain('重試')
    expect(state.translations).toEqual({})
    await vi.advanceTimersByTimeAsync(4800)
    expect(state.translations).toEqual({ 1: 'FIRST', 2: 'SECOND' })
    expect(state.translationError).toBeNull()
  })

  it('請求失敗最多重試一次，保留原文，下一批仍可成功', async () => {
    const { assistant, request, state } = setup()
    request.mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error())
    assistant.enqueue(1, 'first')
    await vi.advanceTimersByTimeAsync(10000)
    expect(request).toHaveBeenCalledTimes(2)
    expect(state.translationError).toContain('原文')
    assistant.enqueue(2, 'second')
    await vi.advanceTimersByTimeAsync(1000)
    expect(state.translations).toEqual({ 2: 'SECOND' })
    expect(state.translationError).toBeNull()
  })

  it('切換語言與停止翻譯清空佇列，忽略先前未完成請求', async () => {
    const { assistant, request, state } = setup()
    let respond!: (text: string) => void
    request.mockImplementationOnce(() => new Promise((resolve) => { respond = resolve }))
    assistant.enqueue(1, 'original')
    await vi.advanceTimersByTimeAsync(1000)
    assistant.setTranslation('translate-en')
    assistant.enqueue(2, 'new')
    respond('舊翻譯')
    await vi.advanceTimersByTimeAsync(2500)
    expect(state.translations).toEqual({ 2: 'NEW' })
    assistant.enqueue(3, 'off')
    assistant.setTranslation(null)
    await vi.advanceTimersByTimeAsync(5000)
    expect(request).toHaveBeenCalledTimes(2)
    expect(state.translations).toEqual({})
  })
})

it('原文模式停止送出，回到相同翻譯語言時不重送已確認過的原文', async () => {
  vi.useFakeTimers()
  const { assistant, state, request } = setup()
  assistant.enqueue(1, 'one')
  await vi.advanceTimersByTimeAsync(1000)
  assistant.setTranslation(null)
  assistant.enqueue(2, 'two')
  expect(state.translations).toEqual({})
  assistant.setTranslation('translate-zh')
  expect(state.translations).toEqual({ 1: 'ONE' })
  assistant.setTranslation('translate-en')
  expect(state.translations).toEqual({})
  await vi.advanceTimersByTimeAsync(5000)
  expect(request).toHaveBeenCalledTimes(1)
})

describe('splitReply', () => {
  it('英文回覆與中文翻譯分段，沒有標記時整段保留', () => {
    expect(splitReply('Sure, I can.\n\n中文：可以，我來處理。')).toEqual({ main: 'Sure, I can.', translation: '可以，我來處理。' })
    expect(splitReply('好的，我們週三確認。')).toEqual({ main: '好的，我們週三確認。' })
  })
})
