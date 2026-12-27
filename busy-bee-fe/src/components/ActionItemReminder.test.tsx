import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { ActionItem } from '../services/api/client'
import { ActionItemReminder } from './ActionItemReminder'

const save = vi.hoisted(() => vi.fn())
vi.mock('../services/token', () => ({ getIdToken: async () => 'token' }))
vi.mock('../services/api/client', () => ({ updateActionItemReminder: save }))

const item: ActionItem = {
  id: 'item', meetingId: 'meeting', description: '交付規格', dueText: '', done: false,
  assignee: '', createdAt: '2026-01-02T00:00:00Z', remindBeforeMin: 0,
}

beforeEach(() => { save.mockReset() })

it('尚未排定的待辦可填入本地到期時間並選擇提前三天，只送出單筆設定', async () => {
  const updated = { ...item, dueAt: new Date('2099-02-03T10:30').toISOString(), remindBeforeMin: 4320 }
  save.mockResolvedValue({ actionItem: updated })
  const onSaved = vi.fn()
  render(<ActionItemReminder item={item} onSaved={onSaved} />)
  fireEvent.click(screen.getByRole('button', { name: '設定到期提醒' }))
  expect(screen.getByRole('button', { name: '儲存提醒' })).toBeDisabled()
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['到期當時', '提前 1 小時', '提前 1 天', '提前 3 天'])
  fireEvent.change(screen.getByLabelText('到期時間'), { target: { value: '2099-02-03T10:30' } })
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '4320' } })
  expect(screen.getByRole('status')).toHaveTextContent(/2099\/01\/31 10:30/)
  fireEvent.click(screen.getByRole('button', { name: '儲存提醒' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(updated))
  expect(save).toHaveBeenCalledWith('token', item.id, updated.dueAt, 4320)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('相同到期時間只改提前量保留秒數並提示不重送，失敗可再試', async () => {
  const dueAt = '2099-01-01T01:00:50.000Z'
  const onSaved = vi.fn()
  save.mockRejectedValue(new Error('連線失敗'))
  render(<ActionItemReminder item={{ ...item, dueAt, remindedAt: '2098-12-31T01:00:00Z' }} onSaved={onSaved} />)
  fireEvent.click(screen.getByRole('button', { name: /到期當時/ }))
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '60' } })
  expect(screen.getByRole('status')).toHaveTextContent('不會重送')
  fireEvent.click(screen.getByRole('button', { name: '儲存提醒' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('無法儲存提醒')
  expect(save).toHaveBeenCalledWith('token', item.id, dueAt, 60)
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: '儲存提醒' })).toBeEnabled()
})

it('完成的待辦不提供提醒操作', () => {
  render(<ActionItemReminder item={{ ...item, done: true }} onSaved={vi.fn()} />)
  expect(screen.queryByRole('button')).toBeNull()
})
