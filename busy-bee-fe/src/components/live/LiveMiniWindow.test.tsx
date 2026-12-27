import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LiveMiniWindow } from './LiveMiniWindow'

function mockPiP() {
  const child = Object.assign(new EventTarget(), {
    document: document.implementation.createHTMLDocument(),
    close: vi.fn(),
    closed: false,
  })
  const requestWindow = vi.fn(async () => child)
  vi.stubGlobal('documentPictureInPicture', { requestWindow })
  return { child, requestWindow }
}

afterEach(() => vi.unstubAllGlobals())

describe('LiveMiniWindow', () => {
  it('不支援時隱藏入口，請求遭拒時保留主畫面', async () => {
    const { rerender } = render(<LiveMiniWindow>字幕</LiveMiniWindow>)
    expect(screen.queryByRole('button')).toBeNull()
    const { requestWindow } = mockPiP()
    requestWindow.mockRejectedValueOnce(new Error('Denied'))
    rerender(<LiveMiniWindow>字幕</LiveMiniWindow>)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '迷你窗' })))
    expect(screen.getByRole('alert')).toHaveTextContent('無法開啟迷你窗')
    expect(screen.getByRole('button')).toBeEnabled()
  })

  it('同步顯示更新並執行原操作，系統關閉時可再開啟，卸載時主動關閉', async () => {
    const { child, requestWindow } = mockPiP()
    const onMark = vi.fn()
    const { rerender, unmount } = render(<LiveMiniWindow>字幕</LiveMiniWindow>)
    const open = async () => act(async () => fireEvent.click(screen.getByRole('button', { name: '迷你窗' })))
    await open()
    expect(child.document.body.textContent).toContain('字幕')
    rerender(<LiveMiniWindow><button onClick={onMark}>標記</button></LiveMiniWindow>)
    act(() => within(child.document.body).getByText('標記').click())
    expect(onMark).toHaveBeenCalledTimes(1)
    act(() => { child.dispatchEvent(new Event('pagehide')) })
    await open()
    expect(requestWindow).toHaveBeenCalledTimes(2)
    unmount()
    expect(child.close).toHaveBeenCalledTimes(1)
  })

  it('結束後才取得視窗仍會關閉，不留下空窗', async () => {
    const { child } = mockPiP()
    const { unmount } = render(<LiveMiniWindow>字幕</LiveMiniWindow>)
    fireEvent.click(screen.getByRole('button', { name: '迷你窗' }))
    unmount()
    await Promise.resolve()
    expect(child.close).toHaveBeenCalledTimes(1)
  })
})

it('待機不開窗，開窗後同步主題，關閉後停止同步', async () => {
  const { child, requestWindow } = mockPiP()
  const priorClass = document.documentElement.className
  try {
    render(<LiveMiniWindow>字幕</LiveMiniWindow>)
    expect(requestWindow).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '迷你窗' })) })
    await act(async () => { document.documentElement.className = 'dark' })
    expect(child.document.documentElement.className).toBe('dark')
    fireEvent.click(screen.getByRole('button', { name: '收起迷你窗' }))
    expect(child.close).toHaveBeenCalledTimes(1)
    await act(async () => { document.documentElement.className = '' })
    expect(child.document.documentElement.className).toBe('dark')
  } finally {
    document.documentElement.className = priorClass
  }
})
