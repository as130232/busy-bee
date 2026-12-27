import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { estimate, UsagePanel } from './UsagePanel'

const data = { month: '2026-12', liveSeconds: 90, models: [
  { model: 'flash', requests: 3, inputTokens: 1_000_000, outputTokens: 500_000 },
] }
vi.mock('../services/token', () => ({ getIdToken: async () => 'token' }))
vi.mock('../services/api/client', () => ({ getMonthlyUsage: async () => data }))

it('不把未定價的模型、負數或缺少費率的即時用量當免費', () => {
  const rates = { 'flash:in': '1', 'flash:out': '2' }
  expect(estimate(data, rates)).toBeNull()
  expect(estimate(data, { ...rates, live: '-1' })).toBeNull()
  expect(estimate(data, { ...rates, live: '2' })).toBe(5)
  expect(estimate(data, { ...rates, live: '0' })).toBe(2)
})

it('按帳號儲存費率，超過預算會提示', async () => {
  localStorage.setItem('bb:rates:a', JSON.stringify({ 'flash:in': '1', 'flash:out': '2', live: '0' }))
  const first = render(<UsagePanel owner="a" />)
  expect(await screen.findByText(/2\.0000/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/每月預算（僅提醒）/), { target: { value: '1' } })
  expect(screen.getByText('已達本月預算')).toBeInTheDocument()
  first.unmount()
  render(<UsagePanel owner="b" />)
  expect(await screen.findByText(/請填妥費率/)).toBeInTheDocument()
})
