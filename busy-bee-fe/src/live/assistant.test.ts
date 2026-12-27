import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveAssistant, type AssistantState } from './assistant'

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
    assistant.suggest('reply-en', 'a'.repeat(12000) + '最新發言')
    await vi.advanceTimersByTimeAsync(1)
    expect(request.mock.calls[1]).toEqual(['meeting', 'reply-en', 'a'.repeat(11996) + '最新發言'])
    assistant.suggest('closing', '檢查')
    await vi.advanceTimersByTimeAsync(1700)
    expect(request).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(500)
    expect(request).toHaveBeenLastCalledWith('meeting', 'translate-zh', 'wait')
    await vi.advanceTimersByTimeAsync(200)
    expect(request).toHaveBeenLastCalledWith('meeting', 'closing', '檢查')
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
