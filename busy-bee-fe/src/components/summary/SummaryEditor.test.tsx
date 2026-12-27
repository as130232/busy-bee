import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError, draftSummary, saveSummary, summaryHistory, type MeetingDetail, type SummaryDocument,
} from '../../services/api/client'
import { SummaryEditor } from './SummaryEditor'

vi.mock('../../services/token', () => ({ getIdToken: async () => 'token' }))
vi.mock('../../services/api/client', async (original) => ({
  ...await original<typeof import('../../services/api/client')>(),
  draftSummary: vi.fn(), saveSummary: vi.fn(), summaryHistory: vi.fn(),
}))

const point = { heading: '時程', text: '明天', speaker: 'A', startMs: 0 }
const sections = [
  { type: 'topics', title: '議題', items: [point] },
  { type: 'decisions', title: '決議', items: [{ text: '保留原案' }] },
]
const meeting = {
  id: 'm1', summaryRevision: 'v1', summary: '第一版', summarySections: sections, summaryPins: ['decisions'],
  transcript: '逐字稿', transcriptSegments: [], speakerNames: {}, audioDeleted: true, status: 'completed',
} as MeetingDetail
const candidate: SummaryDocument = { summary: '新版預覽', sections, pins: ['decisions'] }
const saved = { ...meeting, summaryRevision: 'v2' }
const props = { meeting, visible: true, correctionRunning: false, onSaved: vi.fn(), onReload: vi.fn() }

const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
function start() {
  const page = render(<SummaryEditor {...props} />)
  click('編輯摘要')
  return page
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(draftSummary).mockResolvedValue(candidate)
  vi.mocked(saveSummary).mockResolvedValue(saved)
  vi.mocked(summaryHistory).mockResolvedValue([{ archivedAt: '2026-12-01T00:00:00Z', document: candidate }])
})

describe('摘要手動編輯', () => {
  it('沒有版本不顯示入口，另場會議不沿用草稿', () => {
    const page = start()
    change('簡述', '修改')
    page.rerender(<SummaryEditor {...props} meeting={{ ...meeting, id: 'm2', summaryRevision: undefined }} />)
    expect(screen.queryByRole('button')).toBeNull()
    page.rerender(<SummaryEditor {...props} meeting={{ ...meeting, id: 'm2' }} />)
    click('編輯摘要')
    expect(screen.getByLabelText('簡述')).toHaveValue('第一版')
  })

  it('手改自動保留，可自行解除。切分頁不丟草稿，確認才寫入且保存講者與時間碼', async () => {
    const page = start()
    expect(summaryHistory).not.toHaveBeenCalled()
    change('簡述', '重新整理')
    expect(screen.getByLabelText('保留簡述')).toBeChecked()
    fireEvent.click(screen.getByLabelText('保留簡述'))
    fireEvent.click(screen.getByText('議題 · 1 項'))
    change('議題重點 1', '下週')
    expect(screen.getByLabelText('保留議題')).toBeChecked()
    expect(screen.queryByRole('button', { name: 'AI 重寫' })).toBeNull()
    page.rerender(<SummaryEditor {...props} visible={false} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    page.rerender(<SummaryEditor {...props} />)
    expect(screen.getByLabelText('議題重點 1')).toHaveValue('下週')
    click('預覽變更')
    expect(saveSummary).not.toHaveBeenCalled()
    click('確認儲存')
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(saved))
    expect(saveSummary).toHaveBeenCalledWith('token', 'm1', {
      revision: 'v1',
      document: {
        summary: '重新整理', pins: ['decisions', 'topics'],
        sections: [{ ...sections[0], items: [{ ...point, text: '下週' }] }, sections[1]],
      },
    })
    expect(point.text).toBe('明天')
  })

  it('409 與背景更新都不可覆寫舊草稿，重載後須先對照再放棄', async () => {
    vi.mocked(saveSummary).mockRejectedValueOnce(new ApiError(40900, 'internal', 409))
    const page = start()
    change('簡述', '保留我的草稿')
    click('預覽變更')
    click('確認儲存')
    expect(await screen.findByRole('alert')).toHaveTextContent('重新載入')
    expect(button('確認儲存')).toBeDisabled()
    click('重新載入會議')
    expect(props.onReload).toHaveBeenCalledOnce()
    expect(button('確認儲存')).toBeDisabled()
    page.rerender(<SummaryEditor {...props} meeting={{ ...saved, summary: '其他分頁的變更' }} />)
    expect(button('確認儲存')).toBeDisabled()
    expect(screen.getByText('保留我的草稿')).toBeVisible()
    fireEvent.click(screen.getByText('對照目前摘要'))
    expect(screen.getByText('其他分頁的變更')).toBeVisible()
    click('放棄草稿')
    expect(screen.getByLabelText('簡述')).toHaveValue('其他分頁的變更')
  })

  it('儲存失敗保留草稿，重試期間若已收到新版，不能用晚來的儲存回應覆蓋', async () => {
    const page = start()
    let resolve!: (response: MeetingDetail) => void
    vi.mocked(saveSummary).mockRejectedValueOnce(new Error('private'))
      .mockImplementationOnce(() => new Promise((done) => { resolve = done }))
    change('簡述', '草稿')
    click('預覽變更')
    click('確認儲存')
    expect(await screen.findByRole('alert')).toHaveTextContent('草稿仍在')
    expect(screen.queryByText('private')).toBeNull()
    click('確認儲存')
    await waitFor(() => expect(saveSummary).toHaveBeenCalledTimes(2))
    page.rerender(<SummaryEditor {...props} meeting={{ ...saved, summaryRevision: 'v3' }} />)
    await act(async () => resolve(saved))
    expect(props.onSaved).not.toHaveBeenCalled()
    expect(button('確認儲存')).toBeDisabled()
  })
})

describe('AI 摘要草稿', () => {
  it.each([
    ['整份', {}, false, false],
    ['區塊', { sectionIndex: 0 }, true, false],
    ['重點', { sectionIndex: 0, pointIndex: 0 }, true, true],
  ] as const)('無音檔仍可依逐字稿產生%s，保留索引 0，預覽後可放棄', async (_, target, section, item) => {
    start()
    click('AI 重寫')
    expect(screen.getByText(/音檔已刪除/)).toBeVisible()
    expect(screen.getByRole('option', { name: '決議（已保留）' })).toBeDisabled()
    if (section) change('重寫範圍', '0')
    if (item) change('選擇重點', '0')
    change('重寫指令', '  簡短  ')
    click('產生摘要草稿')
    expect(await screen.findByText('新版預覽')).toBeVisible()
    expect(draftSummary).toHaveBeenCalledWith('token', 'm1', { ...target, revision: 'v1', instruction: '簡短' })
    click('放棄草稿')
    expect(screen.queryByText('新版預覽')).toBeNull()
    expect(saveSummary).not.toHaveBeenCalled()
  })

  it('生成後可以編輯再確認，既有保留項目跟著送回', async () => {
    start()
    click('AI 重寫')
    click('產生摘要草稿')
    await screen.findByText('新版預覽')
    click('繼續編輯')
    expect(screen.getByLabelText('簡述')).toHaveValue('新版預覽')
    change('簡述', '我修改的內容')
    click('預覽變更')
    click('確認儲存')
    await waitFor(() => expect(saveSummary).toHaveBeenCalledWith('token', 'm1', {
      revision: 'v1', document: { ...candidate, summary: '我修改的內容', pins: ['decisions', '$summary'] },
    }))
  })

  it('逐字稿不存在時停用生成，仍提供手動編輯', () => {
    render(<SummaryEditor {...props} meeting={{ ...meeting, transcript: '' }} />)
    click('編輯摘要')
    click('AI 重寫')
    expect(button('產生摘要草稿')).toBeDisabled()
    click('手動編輯')
    expect(screen.getByLabelText('簡述')).toBeEnabled()
  })

  it('生成期間禁止切到手動編輯，延遲回應只能預覽，不得用新版本寫入', async () => {
    const page = start()
    let resolve!: (value: SummaryDocument) => void
    vi.mocked(draftSummary).mockImplementationOnce(() => new Promise((done) => { resolve = done }))
    click('AI 重寫')
    click('產生摘要草稿')
    expect(button('手動編輯')).toBeDisabled()
    await waitFor(() => expect(draftSummary).toHaveBeenCalledOnce())
    page.rerender(<SummaryEditor {...props} meeting={saved} />)
    await act(async () => resolve(candidate))
    expect(screen.getByRole('alert')).toHaveTextContent('重新載入')
    expect(button('確認儲存')).toBeDisabled()
    expect(saveSummary).not.toHaveBeenCalled()
  })
})

describe('摘要版本紀錄', () => {
  it('版本清單載入失敗可以重試，空清單不提供還原', async () => {
    vi.mocked(summaryHistory).mockRejectedValueOnce(new Error()).mockResolvedValueOnce([])
    start()
    click('版本紀錄')
    expect(await screen.findByRole('alert')).toHaveTextContent('無法載入版本')
    click('重新載入版本')
    expect(await screen.findByText('尚無舊版本')).toBeVisible()
    expect(screen.queryByRole('button', { name: '確認還原' })).toBeNull()
  })

  it('先預覽再還原，校正期間不能寫入', async () => {
    const page = start()
    click('版本紀錄')
    fireEvent.click(await screen.findByText('新版預覽'))
    expect(summaryHistory).toHaveBeenCalledWith('token', 'm1')
    expect(saveSummary).not.toHaveBeenCalled()
    page.rerender(<SummaryEditor {...props} correctionRunning />)
    expect(button('確認還原')).toBeDisabled()
    page.rerender(<SummaryEditor {...props} />)
    click('確認還原')
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith(saved))
    expect(saveSummary).toHaveBeenCalledWith('token', 'm1', { revision: 'v1', document: candidate })
  })
})
