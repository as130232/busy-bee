import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'

import { MeetingsPage } from './MeetingsPage'

vi.mock('../hooks/useLibrary', () => ({ useLibrary: () => ({ library: { projects: [] } }) }))
vi.mock('../hooks/useMeetings', () => ({
  useMeetings: () => ({
    meetings: [{
      id: 'meeting-1', scenario: 'meeting', title: '週會', tags: ['進度'],
      status: 'completed', createdAt: '2026-01-01T00:00:00Z', imported: false,
    }],
  }),
}))

it('進階篩選獨立於情境捲動列，無結果時可一次還原搜尋、情境和進階篩選', () => {
  render(<MemoryRouter><MeetingsPage /></MemoryRouter>)
  const search = screen.getByRole('searchbox', { name: '搜尋標題或逐字稿' })
  const scenarios = within(screen.getByRole('group', { name: '紀錄情境' }))
  expect(scenarios.queryByRole('button', { name: '篩選' })).toBeNull()
  fireEvent.change(search, { target: { value: '預算' } })
  fireEvent.click(scenarios.getByRole('button', { name: '想法' }))
  fireEvent.click(screen.getByRole('button', { name: '篩選' }))
  const filters = within(screen.getByRole('dialog'))
  fireEvent.click(filters.getByRole('button', { name: '匯入' }))
  fireEvent.click(filters.getByRole('button', { name: '#進度' }))
  fireEvent.click(filters.getByRole('button', { name: '完成' }))
  expect(screen.getByRole('button', { name: '篩選 2' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '清除搜尋與篩選' }))
  expect(search).toHaveValue('')
  expect(scenarios.getByRole('button', { name: '全部' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '篩選' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByText('週會')).toBeVisible()
})
