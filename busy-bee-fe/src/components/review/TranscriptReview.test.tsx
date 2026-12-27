import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { editMeetingSegment, updateMeetingSpeakers, type MeetingDetail } from '../../services/api/client'
import { assistMeeting } from '../../services/assist'
import { TranscriptEditor } from '../TranscriptEditor'
import { loadNames, loadReview } from './storage'

vi.mock('../../services/token', () => ({ getIdToken: vi.fn(async () => 'tok') }))
vi.mock('../../services/api/client', () => ({ editMeetingSegment: vi.fn(), updateMeetingSpeakers: vi.fn() }))
vi.mock('../../services/assist', () => ({ assistMeeting: vi.fn() }))

const meeting = {
  id: 'm1', status: 'completed', speakerNames: {},
  transcriptSegments: [
    { speaker: 'A', text: 'alpha ALPHA', startMs: 0, endMs: 1000, manuallyEdited: false },
    { speaker: 'B', text: 'omega', startMs: 1000, endMs: 2000, manuallyEdited: false },
    { speaker: 'B', text: 'Alpha?', startMs: 2000, endMs: 3000, manuallyEdited: false, lowConfidence: true },
  ],
} as MeetingDetail

const editor = (userId = 'me', id = 'm1') => (
  <TranscriptEditor userId={userId} meeting={{ ...meeting, id }} timeMs={2200} onUpdated={vi.fn()} />
)

afterEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})

describe('會後逐字稿', () => {
  it('標示時間連結與搜尋命中，支援前後循環和組合篩選，保留正確編輯索引', async () => {
    const user = userEvent.setup()
    const { container } = render(editor())
    expect(container.querySelector('[data-target]')).toHaveTextContent('Alpha?')
    const current = () => container.querySelector('mark[aria-current]')
    await user.type(screen.getByRole('searchbox'), 'alpha')
    expect(container.querySelectorAll('mark')).toHaveLength(3)
    expect(current()).toHaveTextContent('alpha')
    await user.click(screen.getByRole('button', { name: '上一筆' }))
    expect(current()).toHaveTextContent('Alpha')
    await user.click(screen.getByRole('button', { name: '下一筆' }))
    expect(current()).toHaveTextContent('alpha')
    await user.selectOptions(screen.getByLabelText('篩選講者'), 'B')
    await user.click(screen.getByRole('button', { name: '低信心' }))
    await user.clear(screen.getByRole('searchbox'))
    expect(screen.queryByText('omega')).not.toBeInTheDocument()

    vi.mocked(editMeetingSegment).mockResolvedValue({ meeting })
    await user.click(screen.getByLabelText('修正文字'))
    await user.type(screen.getByRole('textbox'), '確認')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    expect(editMeetingSegment).toHaveBeenCalledWith('tok', 'm1', 2, 'Alpha?確認')
  })

  it('段落收藏在同場重開可見，其他帳號和會議讀不到', async () => {
    const user = userEvent.setup()
    const { rerender } = render(editor())
    const bookmark = () => screen.getByRole('button', { name: '收藏 0:02 段落' })
    await user.click(bookmark())
    await user.click(screen.getByRole('button', { name: '收藏' }))
    expect(screen.queryByText('omega')).not.toBeInTheDocument()
    expect(bookmark()).toHaveAttribute('aria-pressed', 'true')
    rerender(editor('other'))
    expect(bookmark()).toHaveAttribute('aria-pressed', 'false')
    rerender(editor('me', 'm2'))
    expect(bookmark()).toHaveAttribute('aria-pressed', 'false')
    rerender(editor())
    expect(bookmark()).toHaveAttribute('aria-pressed', 'true')
  })

  it('改名儲存後跨場提供候選，不自動套用講者或自我指定', async () => {
    const user = userEvent.setup()
    const { rerender } = render(editor())
    vi.mocked(updateMeetingSpeakers).mockResolvedValue({ meeting })
    await user.click(screen.getByRole('button', { name: 'A' }))
    await user.type(screen.getByLabelText('講者名稱'), 'Amy')
    await user.click(screen.getByLabelText('這是我（限本場）'))
    await user.click(screen.getByRole('button', { name: '儲存' }))
    expect(updateMeetingSpeakers).toHaveBeenCalledWith('tok', 'm1', { A: 'Amy' })
    expect(loadNames('me')).toEqual(['Amy'])
    expect(loadReview('me', 'm1').self).toBe('A')
    rerender(editor('me', 'm2'))
    await user.click(screen.getByRole('button', { name: 'A' }))
    expect(screen.getByLabelText('這是我（限本場）')).not.toBeChecked()
    expect(screen.getByLabelText('講者名稱')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Amy' }))
    expect(screen.getByLabelText('講者名稱')).toHaveValue('Amy')
  })

  it('只指定自己不送改名請求，且每場僅指定一位講者', async () => {
    const user = userEvent.setup()
    render(editor())
    for (const code of ['A', 'B']) {
      await user.click(screen.getByRole('button', { name: code }))
      await user.click(screen.getByLabelText('這是我（限本場）'))
      await user.click(screen.getByRole('button', { name: '儲存' }))
      expect(loadReview('me', 'm1').self).toBe(code)
    }
    expect(updateMeetingSpeakers).not.toHaveBeenCalled()
  })

  it('講者改名請求進行時切換帳號，不在回傳後重新儲存名稱', async () => {
    const user = userEvent.setup()
    let finish!: (value: { meeting: MeetingDetail }) => void
    vi.mocked(updateMeetingSpeakers).mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const { rerender } = render(editor())
    await user.click(screen.getByRole('button', { name: 'A' }))
    await user.type(screen.getByLabelText('講者名稱'), 'Amy')
    await user.click(screen.getByRole('button', { name: '儲存' }))
    rerender(editor('other'))
    await act(async () => finish({ meeting }))
    expect(loadNames('me')).toEqual([])
    expect(loadNames('other')).toEqual([])
  })

  it('僅送選取的原文給 AI，英文建議可手動收藏和移除，提問不寫入儲存空間', async () => {
    const user = userEvent.setup()
    vi.mocked(assistMeeting).mockResolvedValue('更自然的說法')
    render(editor())
    await user.click(screen.getByRole('button', { name: '0:00 段落助手' }))
    const source = screen.getByLabelText('逐字稿原文') as HTMLTextAreaElement
    fireEvent.select(source, { target: { selectionStart: 0, selectionEnd: 5 } })
    expect(assistMeeting).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '翻成中文' }))
    expect(assistMeeting).toHaveBeenCalledWith('m1', 'translate-zh', 'alpha', undefined)
    await user.click(screen.getByRole('button', { name: '英文表達建議' }))
    expect(assistMeeting).toHaveBeenCalledWith('m1', 'coach', 'alpha', undefined)
    expect(loadReview('me', 'm1').cards).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: '在此裝置收藏原文與回覆' }))
    expect(loadReview('me', 'm1').cards[0]).toMatchObject({ mode: 'coach', source: 'alpha', result: '更自然的說法' })
    await user.type(screen.getByLabelText('針對這段提問'), '什麼意思')
    await user.click(screen.getByRole('button', { name: '提問' }))
    expect(assistMeeting).toHaveBeenCalledWith('m1', 'ask', 'alpha', '什麼意思')
    await user.click(screen.getByRole('button', { name: '關閉' }))
    await user.click(screen.getByRole('button', { name: '收藏' }))
    await user.click(screen.getByRole('button', { name: /已有學習收藏/ }))
    const dialog = within(screen.getByRole('dialog'))
    await user.click(dialog.getByText(/英文表達建議 · alpha/))
    await user.click(dialog.getByRole('button', { name: '移除這則收藏' }))
    expect(loadReview('me', 'm1').cards).toHaveLength(0)
  })

  it('沒有分段的舊會議可搜尋，過長的原文禁止送出', async () => {
    const user = userEvent.setup()
    render(<TranscriptEditor userId="me" meeting={{ ...meeting, transcriptSegments: [], transcript: 'a'.repeat(12000) + '終' }} onUpdated={vi.fn()} />)
    await user.type(screen.getByRole('searchbox'), '終')
    expect(screen.getByText('終', { selector: 'mark' })).toBeInTheDocument()
    expect(screen.queryByLabelText('修正文字')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '選取原文提問或翻譯' }))
    expect(screen.getByRole('button', { name: '翻成英文' })).toBeDisabled()
    expect(assistMeeting).not.toHaveBeenCalled()
  })
})
