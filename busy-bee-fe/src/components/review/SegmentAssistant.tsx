import { useState } from 'react'
import { Bookmark, X } from 'lucide-react'

import { assistMeeting } from '../../services/assist'
import { Sheet } from '../Sheet'
import { studyModes, type StudyCard, type StudyMode } from './storage'

type Mode = StudyMode | 'ask'
const modes = Object.keys(studyModes) as StudyMode[]

export function SegmentAssistant({
  meetingId, id, label, text, cards, onChange, onClose,
}: {
  meetingId: string
  id: string
  label: string
  text: string
  cards: StudyCard[]
  onChange: (cards: StudyCard[]) => boolean
  onClose: () => void
}) {
  const [excerpt, setExcerpt] = useState('')
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState<Mode | null>(null)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<{ mode: Mode, source: string, result: string }>()
  const source = excerpt || text
  const tooLong = source.length > 12000
  const disabled = !!busy || tooLong || !source.trim()

  const run = async (mode: Mode) => {
    if (disabled) return
    setBusy(mode)
    setError('')
    setAnswer(undefined)
    try {
      const result = await assistMeeting(meetingId, mode, source, mode === 'ask' ? question.trim() : undefined)
      if (!result.trim()) throw new Error('沒有取得分析結果，請再試一次。')
      setAnswer({ mode, source, result })
    } catch (e) {
      setError(e instanceof Error ? e.message : '無法分析此段，請稍後再試。')
    } finally {
      setBusy(null)
    }
  }

  const update = (next: StudyCard[]) => {
    setError(onChange(next) ? '' : '無法儲存收藏，請檢查本機儲存空間。')
  }

  const saved = cards.some((c) => c.mode === answer?.mode && c.source === answer.source && c.result === answer.result)
  return (
    <Sheet onClose={onClose} className="max-h-[85dvh] overflow-y-auto">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 truncate text-base font-semibold">段落助手 · {label}</h2>
        <button type="button" className="btn btn-ghost size-9 px-0" aria-label="關閉" onClick={onClose}>
          <X className="size-4" />
        </button>
      </div>
      <div className="space-y-1">
        <textarea
          aria-label="逐字稿原文"
          className="input h-24 resize-y py-2 leading-6"
          value={text}
          readOnly
          disabled={!!busy}
          onSelect={(e) => setExcerpt(text.slice(e.currentTarget.selectionStart, e.currentTarget.selectionEnd))}
        />
        <p className="m-0 text-xs text-muted">
          {excerpt ? `已選取 ${excerpt.length} 字` : '可在原文中選取部分文字'}，按下功能後才送交 AI。
        </p>
        {tooLong && <p className="m-0 text-xs text-danger">請選取 12,000 字以內的文字。</p>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {modes.map((mode) => (
          <button key={mode} type="button" className="btn btn-secondary h-9 px-2 text-xs" disabled={disabled} onClick={() => void run(mode)}>
            {studyModes[mode]}
          </button>
        ))}
      </div>
      <form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault()
        if (question.trim()) void run('ask')
      }}>
        <input
          aria-label="針對這段提問" className="input min-w-0" placeholder="針對這段提問" maxLength={1000}
          value={question} onChange={(e) => setQuestion(e.target.value)} disabled={!!busy}
        />
        <button type="submit" className="btn btn-primary" disabled={disabled || !question.trim()}>提問</button>
      </form>
      {busy && <p role="status" className="m-0 text-sm text-muted">AI 處理中…</p>}
      {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
      {answer && (
        <div aria-live="polite" className="space-y-2 rounded-lg bg-accent/5 p-3">
          <Comparison source={answer.source} result={answer.result} mode={answer.mode} />
          {answer.mode !== 'ask' && (
            <button type="button" className="btn btn-secondary h-9 px-2 text-xs" disabled={saved} onClick={() => {
              if (answer.mode === 'ask') return
              update([{ segmentId: id, mode: answer.mode, source: answer.source, result: answer.result }, ...cards])
            }}>
              <Bookmark className="size-4" />{saved ? '已收藏' : '在此裝置收藏原文與回覆'}
            </button>
          )}
        </div>
      )}
      {cards.length > 0 && (
        <section className="space-y-2">
          <h3 className="m-0 text-sm font-medium">本段學習收藏</h3>
          {cards.map((card, i) => (
            <details key={i} className="space-y-2 border-t border-border pt-2">
              <summary className="cursor-pointer truncate text-sm">{studyModes[card.mode]} · {card.source}</summary>
              <Comparison {...card} />
              <button type="button" className="btn btn-ghost h-9 px-1 text-xs text-danger" onClick={() => update(cards.filter((c) => c !== card))}>
                移除這則收藏
              </button>
            </details>
          ))}
        </section>
      )}
    </Sheet>
  )
}

function Comparison({ source, result, mode }: { source: string, result: string, mode: Mode }) {
  return (
    <div className="space-y-1 text-sm leading-6 wrap-anywhere whitespace-pre-wrap">
      <p className="m-0 text-muted">{source}</p>
      <h3 className="m-0 text-xs font-semibold text-accent-fg">{mode === 'ask' ? 'AI 回答' : studyModes[mode]}</h3>
      <p className="m-0">{result}</p>
    </div>
  )
}
