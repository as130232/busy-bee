import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Sheet } from './Sheet'

/** 模擬 iOS visualViewport：鍵盤彈出時可視高度縮小，但版面（innerHeight）不變。 */
function mockVisualViewport(height: number, offsetTop = 0) {
  const listeners = new Set<() => void>()
  const vv = {
    height,
    offsetTop,
    scale: 1,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }
  vi.stubGlobal('visualViewport', vv)
  return {
    resize(h: number, top = 0, scale = 1) {
      vv.height = h
      vv.offsetTop = top
      vv.scale = scale
      listeners.forEach((fn) => fn())
    },
  }
}

describe('Sheet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('沒有鍵盤時不加位移（桌機置中樣式不受影響）', () => {
    mockVisualViewport(window.innerHeight)
    render(<Sheet onClose={() => {}}>內容</Sheet>)
    expect(screen.getByRole('dialog').style.bottom).toBe('')
  })

  it('鍵盤彈出時面板上移到鍵盤上方並限制高度', () => {
    const vv = mockVisualViewport(window.innerHeight)
    render(<Sheet onClose={() => {}}>內容</Sheet>)
    act(() => vv.resize(window.innerHeight - 300))
    const panel = screen.getByRole('dialog')
    expect(panel.style.bottom).toBe('300px')
    expect(panel.style.maxHeight).toBe(`${window.innerHeight - 300}px`)
    expect(panel).not.toHaveClass('sm:-translate-y-1/2')

    act(() => vv.resize(window.innerHeight - 300, 300))
    expect(panel.style.bottom).toBe('0px')
    expect(panel.style.maxHeight).toBe(`${window.innerHeight - 300}px`)

    act(() => vv.resize(window.innerHeight))
    expect(panel.style.bottom).toBe('')
    expect(panel).toHaveClass('sm:-translate-y-1/2')
  })

  it('手動放大畫面時不會誤判為鍵盤', () => {
    const vv = mockVisualViewport(window.innerHeight)
    render(<Sheet onClose={() => {}}>內容</Sheet>)
    act(() => vv.resize(window.innerHeight / 2, 10, 2))
    expect(screen.getByRole('dialog').style.maxHeight).toBe('')
  })
})
