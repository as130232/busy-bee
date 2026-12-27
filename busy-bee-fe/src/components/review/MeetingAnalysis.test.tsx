import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ActionItem, MeetingDetail } from '../../services/api/client'
import { assistMeeting } from '../../services/assist'
import { MeetingAnalysis } from './MeetingAnalysis'

vi.mock('../../services/assist', () => ({ assistMeeting: vi.fn() }))

const meeting = {
  id: 'm', durationSeconds: 90,
  transcriptSegments: [
    { speaker: 'B', startMs: 0, endMs: 3000, text: '開始' },
    { speaker: 'A', startMs: 3000, endMs: 4000, text: '結尾' },
  ],
  summarySections: [
    { type: 'decisions', title: '決議', items: [{ text: '週一上線' }] },
    { type: 'open_questions', title: '待確認', items: [{ text: '需要多少人力' }] },
  ],
} as MeetingDetail
const items = [
  { id: '1', description: '尚未決定', assignee: '', dueText: '', done: false },
  { id: '2', description: '已指派', assignee: 'A', dueText: '', dueAt: '2026-12-28T08:00:00Z', done: false },
  { id: '3', description: '執行完成', assignee: '', dueText: '', done: true },
] as ActionItem[]

const page = (visible = true) => <MeetingAnalysis meeting={meeting} userId="me" items={items} visible={visible} />
const generate = () => screen.getByRole('button', { name: '產生草稿' })

afterEach(() => {
  vi.resetAllMocks()
  vi.restoreAllMocks()
})

describe('會議分析', () => {
  it('顯示發言時長占比，列出未完成待辦缺漏，解析過的期限視為已指定', async () => {
    render(page())
    expect(screen.getByText('75.0%')).toBeInTheDocument()
    expect(screen.getByText('2 位講者')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByText(/1 項未指派，1 項缺期限/)).toBeInTheDocument()
    await userEvent.click(screen.getByText('查看 1 項待辦缺漏'))
    expect(screen.getByText('尚未決定')).toBeVisible()
    expect(screen.queryByText('執行完成')).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('查看決議與未決事項'))
    expect(screen.getByText('週一上線')).toBeVisible()
    expect(screen.getByText('需要多少人力')).toBeVisible()
    expect(assistMeeting).not.toHaveBeenCalled()
  })

  it('指定模板後才呼叫文件服務，保留編輯內容並在變更後要求重新確認', async () => {
    const user = userEvent.setup()
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    vi.mocked(assistMeeting).mockResolvedValue('草稿')
    const { rerender } = render(page())
    const select = screen.getByRole('combobox')
    for (const name of ['PRD', 'Tech Spec', 'ADR', 'Daily', 'Sprint', '1on1', '需求', '事故檢討', '學習', 'Jira', 'GitHub', 'Slack', 'Notion']) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument()
    }
    await user.selectOptions(select, 'Jira')
    expect(assistMeeting).not.toHaveBeenCalled()
    await user.click(generate())
    expect(assistMeeting).toHaveBeenCalledWith('m', 'document', '', expect.stringContaining('Jira'))
    const copyButton = () => screen.getByRole('button', { name: '複製草稿' })
    expect(copyButton()).toBeDisabled()
    await user.click(screen.getByRole('checkbox'))
    await user.type(screen.getByLabelText('編輯草稿'), '完成')
    expect(copyButton()).toBeDisabled()
    rerender(page(false))
    rerender(page())
    expect(screen.getByLabelText('編輯草稿')).toHaveValue('草稿完成')
    expect(copy).not.toHaveBeenCalled()
    await user.click(screen.getByRole('checkbox'))
    await user.click(copyButton())
    expect(copy).toHaveBeenCalledWith('草稿完成')
  })

  it('自訂模板及本場提問都不重傳逐字稿，失敗顯示訊息且保留輸入', async () => {
    const user = userEvent.setup()
    vi.mocked(assistMeeting).mockRejectedValueOnce(new Error('請稍後再試')).mockResolvedValueOnce('結論')
    render(page())
    await user.selectOptions(screen.getByRole('combobox'), '自訂模板')
    expect(generate()).toBeDisabled()
    await user.type(screen.getByLabelText('自訂模板內容'), '依發言順序')
    await user.click(generate())
    expect(assistMeeting).toHaveBeenCalledWith('m', 'document', '', '依發言順序')
    expect(screen.getByRole('alert')).toHaveTextContent('請稍後再試')
    expect(screen.getByLabelText('自訂模板內容')).toHaveValue('依發言順序')
    await user.selectOptions(screen.getByRole('combobox'), '本場提問')
    await user.type(screen.getByLabelText('本場問題'), '有結論嗎')
    await user.click(screen.getByRole('button', { name: '送出問題' }))
    expect(assistMeeting).toHaveBeenCalledWith('m', 'ask', '', '有結論嗎')
  })
})
