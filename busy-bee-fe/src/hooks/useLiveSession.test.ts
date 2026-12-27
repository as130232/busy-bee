import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useLiveSession } from './useLiveSession'

const { dispose, state } = vi.hoisted(() => ({ dispose: vi.fn(), state: { phase: 'live' } }))
vi.mock('../live/defaults', () => ({ defaultSessionDeps: vi.fn() }))
vi.mock('../live/session', () => ({
  LiveSession: class {
    subscribe = () => () => {}
    getState = () => state
    dispose = dispose
  },
}))

afterEach(() => vi.unstubAllGlobals())

describe('useLiveSession', () => {
  it('會議中離開頁面前提醒，手機切回前景時重新取得已失效的 Wake Lock', async () => {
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
