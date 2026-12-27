import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { TranscriptLine } from '../../live/session'
import { LiveTranscriptPanel } from './LiveTranscriptPanel'

const at = new Date(2026, 9, 15, 14, 3).getTime()
const lines: TranscriptLine[] = [
  { id: 1, at, who: 'remote', text: '週三上線' },
  { id: 2, at, who: 'local', text: '了解' },
  { id: 3, at, who: 'remote', text: '（斷線 5 秒，正式版會補上）', gap: true },
]

function scrollState(el: HTMLElement, { top, height, client }: { top: number; height: number; client: number }) {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: height })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: client })
  el.scrollTop = top
}

describe('LiveTranscriptPanel', () => {
  it('顯示時間、講者與暫存列', () => {
    render(<LiveTranscriptPanel lines={lines} interim={{ remote: '還在講', local: '' }} />)
    expect(screen.getAllByText('14:03')).toHaveLength(2)
    expect(screen.getAllByText('對方')).toHaveLength(2) // 一列 final ＋ 一列暫存
    expect(screen.getByText('我')).toBeInTheDocument()
    expect(screen.getByText('（斷線 5 秒，正式版會補上）')).toBeInTheDocument()
    expect(screen.getByText('還在講')).toBeInTheDocument()
  })

  it('沒有內容時顯示等待提示', () => {
    render(<LiveTranscriptPanel lines={[]} interim={{ remote: '', local: '' }} />)
    expect(screen.getByText(/等待對方說話/)).toBeInTheDocument()
  })

  it('往上捲時暫停自動捲動並出現「回到最新」，點擊後回到底部', () => {
    const { rerender } = render(<LiveTranscriptPanel lines={lines.slice(0, 1)} interim={{ remote: '', local: '' }} />)
    const box = screen.getByTestId('live-transcript')
    scrollState(box, { top: 0, height: 1000, client: 300 })
    fireEvent.scroll(box)
    rerender(<LiveTranscriptPanel lines={lines} interim={{ remote: '', local: '' }} />)
    expect(box.scrollTop).toBe(0) // 使用者在看舊內容，不被拉走
    const btn = screen.getByRole('button', { name: '回到最新' })
    act(() => btn.click())
    expect(box.scrollTop).toBe(1000)
    expect(screen.queryByRole('button', { name: '回到最新' })).toBeNull()
  })
})

it('麥克風單路標示現場，原文與雙語字幕依定稿識別碼配對', () => {
  render(<LiveTranscriptPanel lines={lines} interim={{ remote: '', local: '暫存' }} translations={{ 2: 'Understood' }} micOnly />)
  expect(screen.getAllByText('現場')).toHaveLength(3)
  expect(screen.queryByText('我')).toBeNull()
  expect(screen.getByText('了解')).toHaveTextContent('Understood')
  expect(screen.getAllByLabelText('AI 翻譯')).toHaveLength(1)
})

it('字幕模式分別顯示原文、雙語及僅翻譯，僅翻譯時不混入未定稿或待譯原文', () => {
  const props = { lines, interim: { remote: '暫存', local: '' }, translations: { 1: 'Launch on Wednesday' } }
  const { rerender } = render(<LiveTranscriptPanel {...props} display="original" />)
  expect(screen.getByText('週三上線')).toBeInTheDocument()
  expect(screen.queryByText('Launch on Wednesday')).toBeNull()
  rerender(<LiveTranscriptPanel {...props} display="bilingual" />)
  expect(screen.getByText('週三上線')).toHaveTextContent('Launch on Wednesday')
  rerender(<LiveTranscriptPanel {...props} display="translated" />)
  expect(screen.getByText('Launch on Wednesday')).toBeInTheDocument()
  expect(screen.queryByText('暫存')).toBeNull()
  expect(screen.queryByText('週三上線')).toBeNull()
  expect(screen.queryByText('了解')).toBeNull()
  expect(screen.getByText(/斷線 5 秒/)).toBeInTheDocument()
})

it('迷你窗僅翻譯時，即使有多筆待譯新字幕仍保留最新譯文', () => {
  const many = Array.from({ length: 12 }, (_, id) => ({ id, who: 'local' as const, at, text: '原文' }))
  render(<LiveTranscriptPanel compact lines={many} translations={{ 1: 'Translation' }}
    interim={{ remote: '', local: '' }} display="translated" />)
  expect(screen.getByText('Translation')).toBeInTheDocument()
  expect(screen.queryByText('原文')).toBeNull()
})
