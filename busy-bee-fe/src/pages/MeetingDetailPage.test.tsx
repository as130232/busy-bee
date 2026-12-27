import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useMeetingDetail } from '../hooks/useMeetingDetail'
import { MeetingDetailPage } from './MeetingDetailPage'

vi.mock('../services/token', () => ({ getIdToken: vi.fn() }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../hooks/useMeetingDetail', () => ({ useMeetingDetail: vi.fn() }))
vi.mock('../components/CorrectionPanel', () => ({ CorrectionPanel: () => <div>校正面板</div> }))
vi.mock('../components/MeetingTools', () => ({ MeetingTools: () => null }))
vi.mock('../components/EditableMeetingTitle', () => ({ EditableMeetingTitle: () => null }))
vi.mock('../components/AudioPlayer', () => ({
  AudioPlayer: ({ audioRef }: { audioRef: React.RefObject<HTMLAudioElement> }) => <audio ref={audioRef} />,
}))
vi.mock('./LiveUnfinishedDetail', () => ({ LiveUnfinishedDetail: () => null }))

function page(time: string, audioDeleted = false) {
  const meeting = {
    id: 'm', status: 'completed', title: '決策會議', scenario: 'meeting', durationSeconds: 60, audioDeleted,
    summary: '討論排程', summaryRevision: '2026-12-27T10:00:00Z', speakerNames: {},
    summarySections: [{ type: 'topics', title: '重點', items: [{ text: '本週驗收', startMs: 1000 }] }],
    transcriptSegments: [
      { speaker: 'A', startMs: 0, endMs: 1000, text: '前言' },
      { speaker: 'B', startMs: 1000, endMs: 2000, text: '主題' },
    ],
  }
  vi.mocked(useMeetingDetail).mockReturnValue({ meeting, artifacts: [], actionItems: [] } as unknown as ReturnType<typeof useMeetingDetail>)
  return render(
    <MemoryRouter initialEntries={['/meetings/m?t=' + time]}>
      <Routes><Route path="/meetings/:id" element={<MeetingDetailPage />} /></Routes>
    </MemoryRouter>,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('會議回顧導覽', () => {
  it('時間連結進入逐字稿，音檔可播放時僅定位一次', () => {
    const { container } = page('1500')
    expect(screen.getByRole('button', { name: '逐字稿' })).toHaveAttribute('aria-current', 'page')
    expect(container.querySelector('[data-target]')).toHaveTextContent('主題')
    const audio = container.querySelector('audio')!
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(1.5)
    expect(audio.paused).toBe(true)
    audio.currentTime = 10
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(10)
  })

  it('無音檔仍可從摘要查看原文並定位逐字稿', async () => {
    const { container } = page('-1', true)
    expect(screen.getByRole('button', { name: /編輯摘要/ })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: /查看 .*逐字稿原文/ }))
    expect(container.querySelector('[data-target]')).toHaveTextContent('主題')
    expect(container.querySelector('audio')).toBeNull()
  })

  it('無效時間不切走預設摘要', () => {
    page('-123')
    expect(screen.getByText('討論排程')).toBeInTheDocument()
  })

  it('已刪錄音仍可搜尋和分析，隱藏播放器、時間跳播、校正和音檔分享', async () => {
    const user = userEvent.setup()
    const { container } = page('0', true)
    expect(container.querySelector('audio')).toBeNull()
    expect(screen.queryByRole('button', { name: /播放/ })).not.toBeInTheDocument()
    expect(screen.queryByText('校正面板')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '分析' }))
    expect(screen.getByText('發言分布')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '更多動作' }))
    expect(screen.queryByText('分享錄音檔')).not.toBeInTheDocument()
    expect(screen.queryByText('AI 重新聽錄音校正')).not.toBeInTheDocument()
  })
})
