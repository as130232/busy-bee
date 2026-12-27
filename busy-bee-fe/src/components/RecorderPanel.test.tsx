import 'fake-indexeddb/auto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { listDrafts, startBackup } from '../recording/backup'
import { RecorderPanel } from './RecorderPanel'

const upload = vi.hoisted(() => vi.fn())
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'user' } }) }))
vi.mock('../services/firebase', () => ({ auth: { currentUser: { uid: 'user', getIdToken: async () => 'token' } } }))
vi.mock('../services/upload', () => ({ uploadAudio: upload }))
vi.mock('../hooks/useLibrary', () => ({
  useLibrary: () => ({ library: { projects: [{ id: 'p1', name: '會議' }, { id: 'p2', name: '開發' }] } }),
}))

beforeEach(async () => {
  upload.mockReset()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (_: unknown, __: unknown, cb: (lock: unknown) => Promise<void>) => cb({}),
      query: async () => ({ held: [] }),
    },
  })
  const backup = startBackup({ ownerId: 'user', scenario: 'idea', language: 'en-US', projectId: 'p1' }, 'audio/mp4', vi.fn())
  backup.append(new Blob([new Uint8Array(4096)]))
  await backup.release()
})

afterEach(() => { vi.restoreAllMocks() })

it('救回上傳沿用原情境、語言與專案，失敗可另選專案，成功才清除', async () => {
  const done = vi.fn()
  upload.mockRejectedValueOnce(new Error('連線失敗')).mockResolvedValueOnce({ id: 'saved' })
  render(<StrictMode><RecorderPanel onUploaded={done} /></StrictMode>)
  fireEvent.click(await screen.findByRole('button', { name: /救回未上傳/ }))
  fireEvent.click(screen.getByRole('button', { name: '救回並上傳' }))
  await screen.findByText('連線失敗')
  expect(upload).toHaveBeenCalledTimes(1)
  expect(upload).toHaveBeenCalledWith('token', expect.stringMatching(/^想法錄音/), expect.objectContaining({ size: 4096 }), expect.any(Function), { scenario: 'idea', language: 'en-US', projectId: 'p1' })
  expect(await listDrafts('user')).toHaveLength(1)
  fireEvent.change(screen.getByLabelText('所屬專案'), { target: { value: 'p2' } })
  fireEvent.click(screen.getByRole('button', { name: '重試上傳' }))
  await waitFor(() => expect(done).toHaveBeenCalledWith({ id: 'saved' }))
  expect(upload).toHaveBeenCalledTimes(2)
  expect(upload.mock.lastCall?.[4]).toMatchObject({ projectId: 'p2' })
  expect(await listDrafts('user')).toEqual([])
})

it('取消捨棄後備份仍在，再次確認才刪除', async () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  render(<RecorderPanel />)
  fireEvent.click(await screen.findByRole('button', { name: /救回未上傳/ }))
  fireEvent.click(screen.getByRole('button', { name: '捨棄' }))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(await listDrafts('user')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: '捨棄' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await listDrafts('user')).toEqual([])
  expect(upload).not.toHaveBeenCalled()
})
