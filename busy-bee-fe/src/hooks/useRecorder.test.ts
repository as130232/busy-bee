import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isRecordingActive } from './recordingGuard'
import { claimDraft, listDrafts } from '../recording/backup'
import { MIN_AUDIO_BYTES, NO_AUDIO_STALL_MS, useRecorder } from './useRecorder'

// 模擬 MediaRecorder：測試主動送出 dataavailable，驗證「有沒有真的收到聲音」的判斷。
class FakeRecorder {
  static isTypeSupported = () => true
  static last: FakeRecorder | null = null
  state: RecordingState = 'inactive'
  mimeType: string
  stream: MediaStream
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(stream: MediaStream, opts: { mimeType: string }) {
    this.stream = stream
    this.mimeType = opts.mimeType
    FakeRecorder.last = this
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.onstop?.()
  }
  pause() {
    this.state = 'paused'
  }
  resume() {
    this.state = 'recording'
  }
  requestData() {}
  emit(bytes: number) {
    this.ondataavailable?.({ data: new Blob([new Uint8Array(bytes)]) })
  }
}

let track: { stop: () => void; onmute: (() => void) | null; onended?: () => void; muted?: boolean }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  track = { stop: vi.fn(), onmute: null }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn(async () => stream) },
    configurable: true,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function startRecording() {
  const hook = renderHook(() => useRecorder())
  await act(async () => {
    await hook.result.current.start()
  })
  return hook
}

const recorder = () => FakeRecorder.last!

describe('useRecorder', () => {
  it('錄音中標記全域旗標，供分頁導覽攔截；結束後解除', async () => {
    const { result } = await startRecording()
    expect(isRecordingActive()).toBe(true)
    recorder().emit(MIN_AUDIO_BYTES)
    await act(async () => {
      await result.current.stop()
    })
    expect(isRecordingActive()).toBe(false)
  })

  it('錄音中元件卸載 → 停止錄音並釋放麥克風，不讓麥克風一直開著', async () => {
    const { unmount } = await startRecording()
    unmount()
    expect(recorder().state).toBe('inactive')
    expect(track.stop).toHaveBeenCalled()
    expect(isRecordingActive()).toBe(false)
  })

  it('錄音中一段時間都沒收到聲音資料 → 顯示警告', async () => {
    const { result } = await startRecording()
    expect(result.current.warning).toBeNull()

    act(() => vi.advanceTimersByTime(NO_AUDIO_STALL_MS + 1000))

    expect(result.current.warning).toMatch(/沒有收到麥克風的聲音/)
  })

  it('持續收到聲音資料 → 不警告', async () => {
    const { result } = await startRecording()

    for (let i = 0; i < 15; i++) {
      act(() => {
        recorder().emit(4000)
        vi.advanceTimersByTime(1000)
      })
    }

    expect(result.current.warning).toBeNull()
  })

  it('麥克風被系統靜音（通話占用）→ 立即警告', async () => {
    const { result } = await startRecording()

    act(() => track.onmute?.())

    expect(result.current.warning).toMatch(/沒有收到麥克風的聲音/)
  })

  it('恢復收到聲音資料 → 警告消失', async () => {
    const { result } = await startRecording()
    act(() => vi.advanceTimersByTime(NO_AUDIO_STALL_MS + 1000))
    expect(result.current.warning).not.toBeNull()

    act(() => recorder().emit(4000))

    expect(result.current.warning).toBeNull()
  })

  it('暫停期間沒有資料不算異常', async () => {
    const { result } = await startRecording()
    act(() => result.current.pause())
    act(() => vi.advanceTimersByTime(NO_AUDIO_STALL_MS * 3))
    act(() => result.current.resume())
    act(() => vi.advanceTimersByTime(1000))

    expect(result.current.warning).toBeNull()
  })

  it('結束時音檔太小 → 不回傳檔案並提示沒錄到聲音', async () => {
    const { result } = await startRecording()
    act(() => recorder().emit(5))

    let file: File | null = new File([], 'x')
    await act(async () => {
      file = await result.current.stop()
    })

    expect(file).toBeNull()
    expect(result.current.error).toMatch(/沒有錄到聲音/)
  })

  it('正常錄音 → 回傳檔案', async () => {
    const { result } = await startRecording()
    act(() => recorder().emit(MIN_AUDIO_BYTES * 4))

    let file: File | null = null
    await act(async () => {
      file = await result.current.stop()
    })

    expect(file).not.toBeNull()
    expect(result.current.error).toBeNull()
  })
})

describe('一般錄音可靠性', () => {
  it('切到背景先要求一段，回前景時補偵測沒有 stop 事件的中斷', async () => {
    const { result } = await startRecording()
    const request = vi.spyOn(recorder(), 'requestData')
    act(() => {
      recorder().emit(4096)
      window.dispatchEvent(new Event('pagehide'))
      recorder().state = 'inactive'
      window.dispatchEvent(new Event('pageshow'))
      vi.advanceTimersByTime(5000)
    })
    expect(request).toHaveBeenCalledTimes(1)
    expect(result.current.phase).toBe('interrupted')
    expect(result.current.elapsedSec).toBe(0)
    await act(async () => { expect((await result.current.stop())?.size).toBe(4096) })
  })

  it('通話占用期間即使收到靜音片段也保留提醒，音軌結束後停止計時', async () => {
    const { result } = await startRecording()
    act(() => {
      track.muted = true
      track.onmute?.()
      recorder().emit(4096)
    })
    expect(result.current.warning).toMatch(/通話/)
    act(() => track.onended?.())
    expect(result.current.phase).toBe('interrupted')
    await act(async () => { expect((await result.current.stop())?.size).toBe(4096) })
  })

  it('結束時系統漏送 stop 仍能收尾，包含等候期間最後送達的音訊', async () => {
    const { result } = await startRecording()
    act(() => recorder().emit(4096))
    recorder().stop = () => { recorder().state = 'inactive' }
    await act(async () => {
      const finished = result.current.stop()
      recorder().emit(2048)
      vi.advanceTimersByTime(3500)
      expect((await finished)?.size).toBe(6144)
    })
    expect(track.stop).toHaveBeenCalled()
    expect(result.current.phase).toBe('idle')
  })

  it('頁面意外卸載時保留最後一段資料，回到錄音頁可救回完整檔案', async () => {
    vi.useRealTimers()
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: (_: unknown, __: unknown, cb: (lock: unknown) => Promise<void>) => cb({}),
        query: async () => ({ held: [] }),
      },
    })
    const { result, unmount } = renderHook(() => useRecorder({ ownerId: 'alice', scenario: 'casual', language: 'auto' }))
    await act(async () => { await result.current.start() })
    act(() => recorder().emit(4000))
    const current = recorder()
    current.stop = () => {
      current.state = 'inactive'
      queueMicrotask(() => {
        current.emit(3000)
        current.onstop?.()
      })
    }
    unmount()
    await waitFor(async () => expect((await listDrafts('alice'))[0]?.bytes).toBe(7000))
    const [draft] = await listDrafts('alice')
    expect(draft).toMatchObject({ scenario: 'casual', language: 'auto' })
    const rescued = await claimDraft('alice', draft.id)
    expect((await rescued.file()).size).toBe(7000)
    await rescued.remove()
  })

  it('備份功能無法使用時仍能正常錄音、結束並取得完整檔案', async () => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
    const { result } = renderHook(() => useRecorder({ ownerId: 'alice', scenario: 'meeting', language: 'zh-TW' }))
    await act(async () => { await result.current.start() })
    act(() => recorder().emit(4096))
    expect(result.current.backupWarning).toMatch(/備份/)
    expect(result.current.phase).toBe('recording')
    await act(async () => { expect((await result.current.stop())?.size).toBe(4096) })
  })

  it('快速重複開始和結束只會取得一次麥克風和一份錄音', async () => {
    const { result } = renderHook(() => useRecorder())
    await act(async () => { await Promise.all([result.current.start(), result.current.start()]) })
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1)
    act(() => recorder().emit(4096))
    await act(async () => {
      const [first, second] = await Promise.all([result.current.stop(), result.current.stop()])
      expect(first?.size).toBe(4096)
      expect(second).toBeNull()
    })
  })

  it('iOS 系統中斷會停止計時，仍可取得中斷前的檔案', async () => {
    const { result } = await startRecording()
    act(() => {
      recorder().emit(4096)
      recorder().stop()
      vi.advanceTimersByTime(5000)
    })
    expect(result.current.phase).toBe('interrupted')
    expect(result.current.elapsedSec).toBe(0)
    await act(async () => { expect((await result.current.stop())?.size).toBe(4096) })
  })
})
