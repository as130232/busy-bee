import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { clearDiagnostics, getDiagnostics, recordDiagnostic } from '../services/diagnostics'
import { AppErrorBoundary } from './AppErrorBoundary'
import { DiagnosticsPanel } from './DiagnosticsPanel'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  act(clearDiagnostics)
})

describe('診斷面板', () => {
  it('新增錯誤會同步更新，只複製安全的摘要，支援清除', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<DiagnosticsPanel />)
    expect(screen.getByText('目前沒有錯誤紀錄')).toBeVisible()
    act(() => recordDiagnostic('error', new Error('敏感內容')))
    fireEvent.click(screen.getByText('複製紀錄'))
    expect(await screen.findByText('已複製診斷紀錄')).toBeVisible()
    expect(writeText).toHaveBeenCalledWith(new Date(getDiagnostics()[0].time).toISOString() + ' dev error Error')
    fireEvent.click(screen.getByText('清除紀錄'))
    expect(screen.getByText('目前沒有錯誤紀錄')).toBeVisible()
    expect(getDiagnostics()).toHaveLength(0)
  })

  it('畫面渲染失敗後仍能返回首頁與查看紀錄，剪貼簿失敗提供說明', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('navigator', {})
    function Broken(): never { throw new SyntaxError('敏感內容') }
    render(<AppErrorBoundary><Broken /></AppErrorBoundary>)
    expect(screen.getByRole('alert')).toHaveTextContent('無法顯示這個頁面')
    expect(screen.getByRole('link', { name: '回首頁' })).toHaveAttribute('href', '/')
    expect(screen.queryByText(/敏感內容/)).toBeNull()
    expect(getDiagnostics()[0]).toMatchObject({ source: 'react', kind: 'SyntaxError' })
    fireEvent.click(screen.getByText('複製紀錄'))
    expect(await screen.findByText(/手動複製/)).toBeVisible()
  })
})
