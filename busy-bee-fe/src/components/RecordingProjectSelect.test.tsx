import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useRecorder } from '../hooks/useRecorder'
import { uploadAudio } from '../services/upload'
import { RecorderPanel } from './RecorderPanel'
import { UploadZone } from './UploadZone'

vi.mock('../hooks/useLibrary', () => ({
  useLibrary: () => ({ library: { projects: [{ id: 'p1', name: '會議' }, { id: 'p2', name: '開發' }] } }),
}))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }))
vi.mock('../hooks/useRecorder', () => ({ useRecorder: vi.fn() }))
vi.mock('../services/firebase', () => ({ auth: { currentUser: { uid: 'me', getIdToken: async () => 'tok' } } }))
vi.mock('../services/upload', () => ({ uploadAudio: vi.fn() }))

afterEach(() => vi.resetAllMocks())

describe('錄音與檔案上傳選擇專案', () => {
  it('將選擇的專案傳入錄音設定，等待權限時鎖定選擇', async () => {
    const user = userEvent.setup()
    const start = vi.fn()
    vi.mocked(useRecorder).mockReturnValue({ phase: 'idle', start } as never)
    const { rerender } = render(<RecorderPanel />)
    await user.selectOptions(screen.getByLabelText('所屬專案'), 'p2')
    expect(useRecorder).toHaveBeenLastCalledWith(expect.objectContaining({ ownerId: 'me', projectId: 'p2' }))
    await user.click(screen.getByRole('button', { name: '開始錄音' }))
    expect(start).toHaveBeenCalledOnce()
    vi.mocked(useRecorder).mockReturnValue({ phase: 'idle', starting: true, start } as never)
    rerender(<RecorderPanel />)
    expect(screen.getByLabelText('所屬專案')).toBeDisabled()
  })

  it('上傳沿用選擇的專案，失敗後可解除指定再重試同一檔案', async () => {
    const user = userEvent.setup()
    vi.mocked(uploadAudio).mockRejectedValueOnce(new Error('無法指定專案')).mockResolvedValueOnce({ title: '訪談' } as never)
    const { container } = render(<UploadZone />)
    const file = new File(['data'], '訪談.wav', { type: 'audio/wav' })
    await user.selectOptions(screen.getByLabelText('所屬專案'), 'p1')
    await user.upload(container.querySelector('input[type=file]')!, file)
    expect(await screen.findByRole('alert')).toHaveTextContent('無法指定專案')
    expect(uploadAudio).toHaveBeenCalledWith('tok', '訪談', file, expect.any(Function), expect.objectContaining({ projectId: 'p1' }))
    await user.selectOptions(screen.getByLabelText('所屬專案'), '')
    await user.click(screen.getByRole('button', { name: '重試' }))
    expect(vi.mocked(uploadAudio).mock.lastCall?.[4]?.projectId).toBeUndefined()
    expect(screen.getByText(/已進入處理佇列/)).toBeInTheDocument()
  })
})
