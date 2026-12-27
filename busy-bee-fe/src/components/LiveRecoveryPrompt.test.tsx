import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LiveRecoveryPrompt } from './LiveRecoveryPrompt'

const { auth, onChange, list, discard, upload } = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'a' } as { uid: string } | null },
  onChange: { notify: () => {} },
  list: vi.fn(),
  discard: vi.fn(),
  upload: vi.fn(),
}))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, handler: () => void) => {
    onChange.notify = handler
    return () => {}
  },
}))
vi.mock('../services/firebase', () => ({ auth }))
vi.mock('../live/defaults', () => ({ recordingStore: { list }, defaultRecoveryDeps: () => ({}) }))
vi.mock('../live/recovery', () => ({ uploadRecovered: upload, discardRecovered: discard }))

const a = { ownerId: 'a', title: '會議甲', meetingId: 'm1', startedAt: 1 }
const b = { ownerId: 'b', title: '會議乙', meetingId: 'm2', startedAt: 2 }

function changeAccount(uid: string | null) {
  act(() => {
    auth.currentUser = uid ? { uid } : null
    onChange.notify()
  })
}

afterEach(() => {
  vi.resetAllMocks()
  auth.currentUser = { uid: 'a' }
})

describe('LiveRecoveryPrompt', () => {
  it('只顯示本人備份，切換帳號立即卸載上一份，登出隱藏', async () => {
    list.mockResolvedValue([a, b])
    render(<LiveRecoveryPrompt />)
    expect(await screen.findByText(/會議甲/)).toBeInTheDocument()
    changeAccount('b')
    expect(screen.queryByText(/會議甲/)).toBeNull()
    expect(await screen.findByText(/會議乙/)).toBeInTheDocument()
    changeAccount(null)
    expect(screen.queryByText(/會議乙/)).toBeNull()
  })

  it('先前帳號延遲回傳的結果不會覆蓋目前帳號的清單', async () => {
    let finish!: (rows: unknown[]) => void
    list.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    list.mockResolvedValueOnce([b])
    render(<LiveRecoveryPrompt />)
    changeAccount('b')
    expect(await screen.findByText(/會議乙/)).toBeInTheDocument()
    await act(async () => { finish([a]) })
    expect(screen.queryByText(/會議甲/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    expect(upload).toHaveBeenCalledWith({}, b, expect.any(Function))
  })

  it('確認捨棄失敗不移除備份，可重試', async () => {
    list.mockResolvedValue([a])
    discard.mockRejectedValueOnce(new Error('offline'))
    render(<LiveRecoveryPrompt />)
    fireEvent.click(await screen.findByRole('button', { name: '捨棄' }))
    expect(discard).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '確認捨棄' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('錄音備份仍保留')
    expect(screen.getByText(/會議甲/)).toBeInTheDocument()
  })
})
