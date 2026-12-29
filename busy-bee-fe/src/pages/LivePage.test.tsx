import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveSession, type SessionDeps, type SessionState } from '../live/session'
import { LivePage } from './LivePage'

const { useLiveSession, call } = vi.hoisted(() => ({ useLiveSession: vi.fn(), call: vi.fn() }))
vi.mock('../hooks/useLiveSession', () => ({ useLiveSession }))
vi.mock('../hooks/useApiCall', () => ({ useApiCall: () => call }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { liveMicTranscription: false } }) }))
vi.mock('../components/ProjectPicker', () => ({
  ProjectPicker: ({ onSelect }: { onSelect: (items: { title: string; text: string }[], id: string) => void }) => (
    <button onClick={() => onSelect([{ title: '前次決議', text: '六月推出' }], 'p1')}>測試專案</button>
  ),
}))

const session = {
  start: vi.fn(),
  finish: vi.fn(),
  level: vi.fn(() => 0),
  mark: vi.fn(),
  ask: vi.fn(),
  suggest: vi.fn(),
  setTranslation: vi.fn(),
  setLanguage: vi.fn(),
}

function setup(overrides: Partial<SessionState> = {}, path = '/live') {
  const state = { ...new LiveSession({} as SessionDeps).getState(), ...overrides }
  useLiveSession.mockReturnValue({ session, state })
  return render(<MemoryRouter initialEntries={[path]}><LivePage /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('AudioContext', class {})
  vi.stubGlobal('AudioWorkletNode', class {})
  vi.stubGlobal('MediaRecorder', class {})
  vi.stubGlobal('navigator', { userAgent: 'iPhone', mediaDevices: { getUserMedia: vi.fn() } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('LivePage', () => {
  it('混音器中斷後停止錄音動畫，顯示可保留已錄片段的處理方式', () => {
    const page = setup({ phase: 'live', recordingInterrupted: true, liveDisabled: true })
    expect(page.container.querySelector('[class*="animate-pulse"]')).toBeNull()
    expect(screen.getByText(/結束並上傳已錄部分/)).toBeInTheDocument()
    expect(screen.queryByText(/錄音仍會繼續/)).toBeNull()
  })

  it('錄音沒有資料時回到紀錄列表，不顯示無效的重試按鈕', () => {
    setup({ phase: 'error', recordingEmpty: true, error: '沒有收到可上傳的錄音' })
    expect(screen.getByRole('link', { name: '回紀錄列表' })).toBeInTheDocument()
    expect(screen.queryByText('重試上傳')).toBeNull()
  })

  it('手機預設使用單路麥克風，選擇專案上下文、語言與暫存模式', () => {
    setup()
    expect(screen.queryByRole('radio', { name: '瀏覽器分頁＋麥克風' })).toBeNull()
    expect(screen.getByRole('radio', { name: /僅麥克風/ })).toBeChecked()
    fireEvent.change(screen.getByLabelText('語音辨識語言'), { target: { value: 'auto' } })
    expect(screen.getByText(/即時字幕以中文辨識/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '測試專案' }))
    expect(screen.getByText('前次決議')).toBeInTheDocument()
    const temporary = screen.getByRole('checkbox', { name: /僅即時輔助/ })
    expect(temporary).not.toBeChecked()
    fireEvent.click(temporary)
    expect(screen.getByText(/異常關閉可回紀錄列表.*24 小時/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /開始即時會議/ }))
    expect(session.start).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'mic', temporary: true, language: 'auto', projectId: 'p1',
      contexts: [{ title: '前次決議', text: '六月推出' }],
    }))
  })

  it('排程會議不提供僅即時輔助模式', async () => {
    call.mockResolvedValue({ meeting: { title: '週會', language: 'en-US', scenario: 'meeting' }, contexts: [] })
    setup({}, '/live?scheduled=m1')
    expect(await screen.findByDisplayValue('週會')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /僅即時輔助/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /開始即時會議/ }))
    expect(session.start).toHaveBeenCalledWith(expect.objectContaining({ scheduledMeetingId: 'm1', temporary: false }))
  })

  it('支援標記、快速與手動提問、AI 建議、翻譯及取消結束', () => {
    setup({ phase: 'live', remoteState: 'open' })
    expect(screen.getAllByRole('meter')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: /標記重點/ }))
    expect(session.mark).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '待辦分工' }))
    expect(session.ask).toHaveBeenCalledWith(expect.stringContaining('負責'))
    fireEvent.change(screen.getByLabelText('會議中提問'), { target: { value: '幾點？' } })
    fireEvent.click(screen.getByRole('button', { name: '送出提問' }))
    expect(session.ask).toHaveBeenCalledWith('幾點？')
    expect(screen.queryByRole('button', { name: '英文回答' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '怎麼回' }))
    expect(session.suggest).toHaveBeenCalledWith('reply', undefined)
    fireEvent.click(screen.getByRole('button', { name: '怎麼回（婉拒）' }))
    expect(session.suggest).toHaveBeenCalledWith('reply', 'decline')
    fireEvent.change(screen.getByLabelText('辨識語言'), { target: { value: 'en-US' } })
    expect(session.setLanguage).toHaveBeenCalledWith('en-US')
    fireEvent.change(screen.getByLabelText('字幕顯示方式'), { target: { value: 'bilingual' } })
    expect(session.setTranslation).toHaveBeenCalledWith('translate-en')
    fireEvent.click(screen.getByRole('button', { name: '結束' }))
    fireEvent.click(screen.getByRole('button', { name: '繼續會議' }))
    expect(session.finish).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '結束' }))
    fireEvent.click(screen.getByRole('button', { name: /查看可能遺漏/ }))
    expect(session.suggest).toHaveBeenCalledWith('closing')
    fireEvent.click(screen.getByRole('button', { name: '結束並上傳' }))
    expect(session.finish).toHaveBeenCalledTimes(1)
  })

  it('分享結束的倒數能用 Escape 取消，取消後不會自動上傳', () => {
    vi.useFakeTimers()
    setup({ phase: 'live', sourceEnded: true })
    expect(screen.getByText(/30 秒後自動結束/)).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    act(() => { vi.advanceTimersByTime(31_000) })
    expect(session.finish).not.toHaveBeenCalled()
    expect(screen.getByText(/現在只接收麥克風的聲音/)).toBeInTheDocument()
  })

  it('僅即時模式的停止分享提醒明確說明會清除資料，仍可倒數結束', () => {
    vi.useFakeTimers()
    setup({ phase: 'live', sourceEnded: true, temporary: true })
    expect(screen.getByRole('button', { name: '結束並刪除' })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(session.finish).toHaveBeenCalledTimes(1)
  })
})

it('待機無音量輪詢與錄音動畫，失去收音時停止閃爍並顯示提示', () => {
  vi.useFakeTimers()
  const idle = setup()
  act(() => { vi.advanceTimersByTime(1000) })
  expect(session.level).not.toHaveBeenCalled()
  expect(idle.container.querySelector('[class*="animate-pulse"]')).toBeNull()
  idle.unmount()
  const muted = setup({ phase: 'live', noAudio: true })
  expect(muted.container.querySelector('[class*="animate-pulse"]')).toBeNull()
  expect(screen.getByText(/持續收不到聲音/)).toBeInTheDocument()
  muted.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('桌機需明確允許桌面系統音訊並顯示其他程式聲音與通知的提醒', () => {
  vi.stubGlobal('navigator', { userAgent: 'Chrome', mediaDevices: { getUserMedia: vi.fn(), getDisplayMedia: vi.fn() } })
  setup()
  const desktop = screen.getByRole('checkbox', { name: /允許分享桌面/ })
  expect(desktop).not.toBeChecked()
  fireEvent.click(desktop)
  expect(screen.getByText(/其他程式的聲音和通知/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /開始即時會議/ }))
  expect(session.start).toHaveBeenCalledWith(expect.objectContaining({ mode: 'tab', systemAudio: true }))
})
