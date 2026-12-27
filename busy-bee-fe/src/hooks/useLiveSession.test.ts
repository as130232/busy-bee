import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useLiveSession } from './useLiveSession'

const { dispose, state, flushAudio, resumeAudio } = vi.hoisted(() => ({
  dispose: vi.fn(), state: { phase: 'live' }, flushAudio: vi.fn(), resumeAudio: vi.fn(),
}))
vi.mock('../live/defaults', () => ({ defaultSessionDeps: vi.fn() }))
vi.mock('../live/session', () => ({
  LiveSession: class {
    subscribe = () => () => {}
    getState = () => state
    flushAudio = flushAudio
    resumeAudio = resumeAudio
    dispose = dispose
  },
}))

afterEach(() => vi.unstubAllGlobals())

describe('useLiveSession', () => {
  it('即使瀏覽器不支援 Wake Lock，切換背景與回前景仍會要求最後一段錄音、恢復收音', () => {
    vi.stubGlobal('navigator', {})
    const { unmount } = renderHook(() => useLiveSession())
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pageshow'))
    expect(flushAudio).toHaveBeenCalledTimes(1)
    expect(resumeAudio).toHaveBeenCalledTimes(1)
    unmount()
    window.dispatchEvent(new Event('pagehide'))
    expect(flushAudio).toHaveBeenCalledTimes(1)
  })

  it('會議中離開頁面前提醒，手機切回前景時重新取得已失效的 Wake Lock', async () => {
    dispose.mockClear()
    const first = { released: false, release: vi.fn(async () => {}) }
    const next = { released: false, release: vi.fn(async () => {}) }
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next)
    vi.stubGlobal('navigator', { wakeLock: { request } })
    const { unmount } = renderHook(() => useLiveSession())
    await act(async () => {})
    expect(request).toHaveBeenCalledTimes(1)
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(true)
    first.released = true
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(request).toHaveBeenCalledTimes(2)
    unmount()
    expect(next.release).toHaveBeenCalledTimes(1)
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(request).toHaveBeenCalledTimes(2)
  })
})
