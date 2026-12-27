import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getLibrary, saveLibrary, projectHistory, deleteAudio, type HistoryEntry, type Library, type MeetingDetail } from '../services/api/client'
import { LibrarySettings } from './LibrarySettings'
import { ProjectPicker } from './ProjectPicker'
import { MeetingTools } from './MeetingTools'

vi.mock('../services/token', () => ({ getIdToken: vi.fn(async () => 'token') }))
vi.mock('../services/api/client', async (original) => ({
  ...await original<typeof import('../services/api/client')>(),
  getLibrary: vi.fn(), saveLibrary: vi.fn(), projectHistory: vi.fn(), deleteAudio: vi.fn(),
}))

const library: Library = {
  version: 3, terms: [], retention: 'keep',
  projects: ['A', 'B'].map((id) => ({ id, name: '專案' + id, background: '', terms: [] })),
}
const entry = (id: string): HistoryEntry => ({
  meetingId: id, title: '會議' + id, date: '2026-12-10T10:00:00Z', sections: [], summary: '摘要' + id, pending: ['追蹤' + id],
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getLibrary).mockResolvedValue(library)
  vi.mocked(saveLibrary).mockImplementation(async (_, value) => ({ ...value, version: 4 }))
  vi.mocked(projectHistory).mockResolvedValue([])
})
describe('知識庫與音檔設定', () => {
  it('選取專案後僅更新該專案，保留版本與個人詞彙', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><LibrarySettings /></MemoryRouter>)
    await user.selectOptions(await screen.findByLabelText('知識庫範圍'), 'A')
    await user.type(screen.getByLabelText('正確詞彙'), 'API')
    await user.type(screen.getByLabelText('常見誤字'), 'APP')
    await user.click(screen.getByLabelText('加入詞彙'))
    await user.click(screen.getByText('儲存變更'))
    expect(await screen.findByText('已儲存')).toBeVisible()
    const saved = vi.mocked(saveLibrary).mock.calls[0][1]
    expect(saved.version).toBe(3)
    expect(saved.terms).toEqual([])
    expect(saved.projects[0].terms).toEqual([{ word: 'API', alias: 'APP' }])
    expect(saved.projects[1]).toEqual(library.projects[1])
  })
  it('切換專案時忽略晚到的前場資料', async () => {
    const user = userEvent.setup()
    const select = vi.fn()
    let late!: (entries: HistoryEntry[]) => void
    vi.mocked(projectHistory).mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
      .mockResolvedValueOnce([entry('B')])
    render(<ProjectPicker onSelect={select} />)
    const picker = await screen.findByRole('combobox')
    await user.selectOptions(picker, 'A')
    await waitFor(() => expect(projectHistory).toHaveBeenCalledWith('token', 'A'))
    await user.selectOptions(picker, 'B')
    await screen.findByText(/已帶入近期決議/)
    await act(async () => late([entry('A')]))
    expect(select).toHaveBeenLastCalledWith([expect.objectContaining({ text: expect.stringContaining('追蹤B') })], 'B')
  })
  it('手動刪音檔必須確認，取消後不發請求', async () => {
    const user = userEvent.setup()
    const updated = vi.fn()
    const meeting = { id: 'm', status: 'completed' } as MeetingDetail
    render(<MeetingTools meeting={meeting} onChanged={updated} />)
    await user.click(screen.getByText(/音檔管理/))
    await user.click(screen.getByText('只刪除音檔'))
    await user.click(screen.getByText('取消'))
    expect(deleteAudio).not.toHaveBeenCalled()
    await user.click(screen.getByText('只刪除音檔'))
    await user.click(screen.getByText('確認刪除音檔'))
    await waitFor(() => expect(updated).toHaveBeenCalledOnce())
    expect(deleteAudio).toHaveBeenCalledWith('token', 'm')
  })
})
