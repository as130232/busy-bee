import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'

import { QA_STORAGE_KEY } from '../services/localData'
import { AskPage } from './AskPage'

const qa = vi.hoisted(() => vi.fn())
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'alice' } }) }))
vi.mock('../services/token', () => ({ getIdToken: async () => 'token' }))
vi.mock('../services/api/client', () => ({
  askCrossMeetingQA: qa,
  getLibrary: async () => ({ projects: [{ id: 'project', name: '蜂巢' }] }),
  listMeetings: async () => ({
    meetings: [
      { id: 'a', title: '定價', createdAt: '2026-01-02T09:00:00', projectId: 'project', tags: ['定案'] },
      { id: 'b', title: '週會', createdAt: '2026-01-01T10:00:00', projectId: 'project', tags: ['研究'] },
      { id: 'c', title: '其他', createdAt: '2026-01-05T10:00:00', tags: ['定案'] },
    ],
  }),
}))

const result = {
  answer: '週五 [1]，週六 [2]，週日 [3]',
  noMatch: false,
  sources: [
    { index: 1, title: '定價', meetingId: 'a', snippet: '週五上線', startMs: 2400 },
    { index: 2, title: '定價', meetingId: 'a', snippet: '第一段', startMs: 0 },
    { index: 3, title: '定價', meetingId: 'a', snippet: '無時間軸' },
  ],
}

beforeEach(() => {
  localStorage.clear()
  qa.mockReset().mockResolvedValue(result)
})

const renderPage = () => render(<MemoryRouter><AskPage /></MemoryRouter>)

async function ask(text: string) {
  const box = screen.getByRole('textbox')
  fireEvent.change(box, { target: { value: text } })
  fireEvent.submit(box.closest('form')!)
  await screen.findByRole('button', { name: '重新產生' })
}

it('專案、標籤、日期交集為空時不能送出，勾選後只送指定範圍', async () => {
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: /提問範圍/ }))
  fireEvent.change(await screen.findByRole('combobox', { name: '專案' }), { target: { value: 'project' } })
  expect(screen.getAllByRole('checkbox')).toHaveLength(2)
  fireEvent.change(screen.getByRole('combobox', { name: '標籤' }), { target: { value: '定案' } })
  fireEvent.change(screen.getByLabelText('起始日期'), { target: { value: '2026-01-03' } })
  expect(screen.getByRole('button', { name: '套用 0 場' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('起始日期'), { target: { value: '2026-01-02' } })
  fireEvent.change(screen.getByLabelText('結束日期'), { target: { value: '2026-01-02' } })
  fireEvent.click(screen.getByRole('checkbox', { name: /定價/ }))
  expect(screen.getByRole('button', { name: '套用 0 場' })).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox', { name: /定價/ }))
  fireEvent.click(screen.getByRole('button', { name: '套用 1 場' }))
  await ask('哪一天？')
  expect(qa).toHaveBeenCalledWith('token', '哪一天？', { meetingIds: ['a'], history: [] })
  await ask('上線嗎？')
  expect(qa.mock.lastCall?.[2]).toMatchObject({ meetingIds: ['a'], history: [expect.stringContaining('哪一天')] })
  fireEvent.click(screen.getByRole('button', { name: /提問範圍/ }))
  fireEvent.click(screen.getByRole('button', { name: '全部會議' }))
  await ask('其他會議呢？')
  expect(qa.mock.lastCall?.[2]).toEqual({ meetingIds: undefined, history: [] })
})

it('內文與來源卡片都支援毫秒跳轉，零毫秒有效，無時間軸則只連到會議', async () => {
  renderPage()
  await ask('哪一天？')
  const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
  const targets = ['/meetings/a?t=2400', '/meetings/a?t=0', '/meetings/a']
  expect(links).toEqual([...targets, ...targets])
})

it('跨帳號不載入問答，追問最多保留四輪，重新產生不重複追加', async () => {
  localStorage.setItem(QA_STORAGE_KEY, JSON.stringify({ ownerId: 'bob', question: '其他人的問題', history: [], result }))
  renderPage()
  expect(screen.queryByText('其他人的問題')).toBeNull()
  for (let i = 0; i < 6; i++) await ask('第' + i + '題')
  const history = qa.mock.lastCall?.[2].history
  expect(history).toHaveLength(4)
  expect(history[0]).toContain('第1題')
  expect(history[3]).not.toContain('[1]')
  fireEvent.click(screen.getByRole('button', { name: '重新產生' }))
  await waitFor(() => expect(qa).toHaveBeenCalledTimes(7))
  expect(qa.mock.lastCall?.[2].history).toEqual(history)
  fireEvent.click(await screen.findByRole('button', { name: '新對話' }))
  expect(localStorage.getItem(QA_STORAGE_KEY)).toBeNull()
})
