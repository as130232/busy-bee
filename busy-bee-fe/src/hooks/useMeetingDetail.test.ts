import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deleteMeeting, getMeeting, listArtifacts, listMeetingActionItems, type MeetingDetail } from '../services/api/client'
import { useMeetingDetail } from './useMeetingDetail'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../services/token', () => ({ getIdToken: vi.fn(async () => 'tok') }))
vi.mock('../live/defaults', () => ({ recordingStore: { remove: vi.fn(async () => {}) } }))
vi.mock('./useMeetingStatusSocket', () => ({ useMeetingStatusSocket: () => {} }))
vi.mock('../services/api/client', () => ({
  getMeeting: vi.fn(),
  listArtifacts: vi.fn(),
  listMeetingActionItems: vi.fn(),
  deleteMeeting: vi.fn(),
  retryMeeting: vi.fn(),
  toggleActionItem: vi.fn(),
  editActionItem: vi.fn(),
  deleteActionItem: vi.fn(),
}))

const meeting = { id: 'm1', status: 'completed' } as MeetingDetail

beforeEach(() => {
  vi.mocked(getMeeting).mockResolvedValue({ meeting })
  vi.mocked(listArtifacts).mockResolvedValue({ artifacts: [] })
  vi.mocked(listMeetingActionItems).mockResolvedValue({ actionItems: [] })
})

describe('useMeetingDetail', () => {
  it('首次載入失敗 → error（整頁錯誤）', async () => {
    vi.mocked(getMeeting).mockRejectedValueOnce(new Error('找不到會議'))
    const { result } = renderHook(() => useMeetingDetail('m1'))
    await waitFor(() => expect(result.current.error).toBe('找不到會議'))
  })

  it('已載入後操作失敗 → 只顯示可關閉的提示，不把整頁換成錯誤', async () => {
    const { result } = renderHook(() => useMeetingDetail('m1'))
    await waitFor(() => expect(result.current.meeting).not.toBeNull())

    vi.mocked(deleteMeeting).mockRejectedValueOnce(new Error('刪除失敗：網路中斷'))
    await act(async () => {
      await result.current.remove()
    })
    expect(result.current.error).toBeNull()
    expect(result.current.notice).toBe('刪除失敗：網路中斷')

    act(() => result.current.dismissNotice())
    expect(result.current.notice).toBeNull()
  })

  it('已載入後背景重新載入失敗 → 保留畫面，不顯示整頁錯誤', async () => {
    const { result } = renderHook(() => useMeetingDetail('m1'))
    await waitFor(() => expect(result.current.meeting).not.toBeNull())

    vi.mocked(getMeeting).mockRejectedValueOnce(new Error('網路抖動'))
    await act(async () => {
      await result.current.reload()
    })
    expect(result.current.error).toBeNull()
    expect(result.current.meeting).not.toBeNull()
  })
})
