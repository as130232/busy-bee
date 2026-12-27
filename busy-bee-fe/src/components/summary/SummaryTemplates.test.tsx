import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, getLibrary, saveLibrary, type Library } from '../../services/api/client'
import { getIdToken } from '../../services/token'
import { SummaryTemplates } from './SummaryTemplates'

vi.mock('../../services/token', () => ({ getIdToken: vi.fn() }))
vi.mock('../../services/api/client', async (original) => ({
  ...await original<typeof import('../../services/api/client')>(),
  getLibrary: vi.fn(),
  saveLibrary: vi.fn(),
}))

const original: Library = {
  version: 3,
  retention: 'week',
  terms: [{ word: '使用者', alias: '用戶' }],
  projects: [{ id: 'p1', name: '週會', background: '產品', terms: [] }],
  templates: [{ name: 'PM', instruction: '按負責人整理' }],
}
const change = vi.fn()
const panel = (text = '  只列決策  ', disabled = false, user = 'alice') => (
  <SummaryTemplates key={user} instruction={text} disabled={disabled} onChange={change} />
)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const input = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const expand = async () => {
  click('摘要模板')
  await screen.findByLabelText('模板名稱')
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getIdToken).mockResolvedValue('token')
  vi.mocked(getLibrary).mockResolvedValue(original)
  vi.mocked(saveLibrary).mockImplementation(async (_, value) => ({ ...value, version: value.version + 1 }))
})

describe('摘要模板', () => {
  it('展開才載入，選擇與套用分開，套用只更新父層指令', async () => {
    render(panel())
    expect(getIdToken).not.toHaveBeenCalled()
    await expand()
    expect(getLibrary).toHaveBeenCalledWith('token')
    input('選擇摘要模板', 'PM')
    expect(change).not.toHaveBeenCalled()
    click('套用')
    expect(change).toHaveBeenCalledWith('按負責人整理')
    expect(saveLibrary).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox', { name: '摘要指令' })).toBeNull()
  })

  it('沒有模板時可建立，更新沿用最新版本且保留其他設定', async () => {
    vi.mocked(getLibrary).mockResolvedValueOnce({ ...original, templates: undefined })
    const { rerender } = render(panel())
    await expand()
    input('模板名稱', '  專案  ')
    click('儲存模板')
    await screen.findByText('模板已儲存')
    expect(saveLibrary).toHaveBeenCalledWith('token', {
      ...original, templates: [{ name: '專案', instruction: '只列決策' }],
    })
    rerender(panel(' 摘錄風險 '))
    input('模板名稱', '風險')
    click('更新模板')
    await waitFor(() => expect(saveLibrary).toHaveBeenLastCalledWith('token', {
      ...original, version: 4, templates: [{ name: '風險', instruction: '摘錄風險' }],
    }))
  })

  it('刪除要另行確認，取消和刪除都不影響編輯中的指令', async () => {
    render(panel())
    await expand()
    input('選擇摘要模板', 'PM')
    click('刪除模板')
    click('取消')
    expect(saveLibrary).not.toHaveBeenCalled()
    click('刪除模板')
    click('確認刪除')
    await screen.findByText('模板已刪除')
    expect(saveLibrary).toHaveBeenCalledWith('token', { ...original, templates: [] })
    expect(change).not.toHaveBeenCalled()
  })

  it('檢查空白、不分大小寫的名稱重複、名稱及指令字數', async () => {
    const { rerender } = render(panel())
    await expand()
    const save = screen.getByRole('button', { name: '儲存模板' })
    for (const value of ['   ', ' pM ', '字'.repeat(41)]) {
      input('模板名稱', value)
      expect(save).toBeDisabled()
    }
    input('模板名稱', '🐝'.repeat(40))
    rerender(panel(' '))
    expect(save).toBeDisabled()
    rerender(panel('字'.repeat(2001)))
    expect(save).toBeDisabled()
    rerender(panel('🐝'.repeat(2000)))
    expect(save).toBeEnabled()
    rerender(panel('內容', true))
    expect(save).toBeDisabled()
    expect(screen.getByLabelText('選擇摘要模板')).toBeDisabled()
    expect(saveLibrary).not.toHaveBeenCalled()
  })

  it('滿 20 個模板時仍能更新既有模板', async () => {
    const templates = Array.from({ length: 20 }, (_, i) => ({ name: String(i), instruction: '內容' }))
    vi.mocked(getLibrary).mockResolvedValueOnce({ ...original, templates })
    render(panel())
    await expand()
    input('模板名稱', '新增')
    expect(screen.getByRole('button', { name: '儲存模板' })).toBeDisabled()
    input('選擇摘要模板', '1')
    click('更新模板')
    await screen.findByText('模板已儲存')
    const saved = vi.mocked(saveLibrary).mock.calls[0][1].templates!
    expect(saved).toHaveLength(20)
    expect(saved[1].instruction).toBe('只列決策')
    expect(saved[0]).toEqual(templates[0])
  })

  it('版本衝突後停止寫入，重新載入其他頁面的資料再由使用者確認', async () => {
    vi.mocked(saveLibrary).mockRejectedValueOnce(new ApiError(40901, 'conflict', 409))
    const fresh = { ...original, version: 5, templates: [{ name: '新模板', instruction: '新內容' }] }
    vi.mocked(getLibrary).mockResolvedValueOnce(original).mockResolvedValueOnce(fresh)
    render(panel())
    await expand()
    input('模板名稱', '我的')
    click('儲存模板')
    expect(await screen.findByRole('alert')).toHaveTextContent('其他頁面已更新')
    expect(screen.queryByText('儲存模板')).toBeNull()
    click('重新載入')
    await screen.findByRole('option', { name: '新模板' })
    expect(screen.getByLabelText('模板名稱')).toHaveValue('我的')
    expect(saveLibrary).toHaveBeenCalledOnce()
    click('儲存模板')
    await screen.findByText('模板已儲存')
    expect(saveLibrary).toHaveBeenLastCalledWith('token', {
      ...fresh, templates: [...fresh.templates, { name: '我的', instruction: '只列決策' }],
    })
    expect(change).not.toHaveBeenCalled()
  })

  it('儲存中阻擋重複送出與收合，連線失敗後保留名稱可重試', async () => {
    let fail!: () => void
    vi.mocked(saveLibrary).mockReturnValueOnce(new Promise((_, reject) => { fail = () => reject(new Error('offline')) }))
    render(panel())
    await expand()
    input('模板名稱', '草稿')
    click('儲存模板')
    expect(screen.getByRole('button', { name: '摘要模板' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '儲存模板' })).toBeDisabled()
    await act(async () => fail())
    expect(screen.getByRole('status')).toHaveTextContent('無法儲存模板')
    expect(screen.getByLabelText('模板名稱')).toHaveValue('草稿')
    click('儲存模板')
    await screen.findByText('模板已儲存')
    expect(saveLibrary).toHaveBeenCalledTimes(2)
  })

  it('父層依帳號切換編輯器後，忽略上一個帳號延遲回傳的清單', async () => {
    let finish!: (value: Library) => void
    vi.mocked(getLibrary).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
      .mockResolvedValueOnce({ ...original, templates: [] })
    const { rerender } = render(panel())
    click('摘要模板')
    await waitFor(() => expect(getLibrary).toHaveBeenCalledOnce())
    vi.mocked(getIdToken).mockResolvedValue('other-token')
    rerender(panel('新指令', false, 'bob'))
    await expand()
    await act(async () => finish(original))
    expect(screen.queryByText('PM')).toBeNull()
    expect(getLibrary).toHaveBeenLastCalledWith('other-token')
  })
})
