import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { listMeetings, type Meeting } from '../services/api/client'
import type { MeetingStatusEvent } from './useMeetingStatusSocket'
import { useMeetings } from './useMeetings'

vi.mock('../services/token', () => ({ getIdToken: vi.fn(async () => 'tok') }))
vi.mock('../services/api/client', () => ({ listMeetings: vi.fn() }))
let emit: (e: MeetingStatusEvent) => void = () => {}
vi.mock('./useMeetingStatusSocket', () => ({
  useMeetingStatusSocket: (onEvent: (e: MeetingStatusEvent) => void) => {
    emit = onEvent
  },
}))

const list = vi.mocked(listMeetings)
const m = (id: string, title: string, status = 'completed') => ({ id, title, status }) as Meeting

beforeEach(() => list.mockReset())

describe('useMeetings', () => {
  it('處理完成事件 → 重新載入，顯示 AI 標題', async () => {
    list.mockResolvedValueOnce({ meetings: [m('a', '會議錄音 12/07', 'analyzing')] })
    const { result } = renderHook(() => useMeetings())
    await waitFor(() => expect(result.current.meetings[0]?.title).toBe('會議錄音 12/07'))

    list.mockResolvedValueOnce({ meetings: [m('a', '發版流程與 API 相容規範')] })
    act(() => emit({ meetingId: 'a', status: 'completed' } as MeetingStatusEvent))
    await waitFor(() => expect(result.current.meetings[0]?.title).toBe('發版流程與 API 相容規範'))
  })

  it('較晚回來的舊搜尋結果不會蓋掉新結果', async () => {
    let resolveOld: (v: { meetings: Meeting[] }) => void = () => {}
    list.mockResolvedValueOnce({ meetings: [] }) // 初次載入
    list.mockImplementationOnce(() => new Promise((r) => (resolveOld = r)))
    list.mockResolvedValueOnce({ meetings: [m('new', 'abc 結果')] })

    const { result, rerender } = renderHook(({ q }) => useMeetings(q), { initialProps: { q: '' } })
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))
    rerender({ q: 'ab' })
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2), { timeout: 1000 })
    rerender({ q: 'abc' })
    await waitFor(() => expect(result.current.meetings[0]?.id).toBe('new'), { timeout: 1000 })

    await act(async () => resolveOld({ meetings: [m('old', 'ab 結果')] }))
    expect(result.current.meetings[0]?.id).toBe('new')
  })
})
