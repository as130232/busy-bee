import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'

import type { TranscriptLine, Who } from '../../live/session'
import type { CaptionDisplay } from '../../live/assistant'

const whoLabel: Record<Who, string> = { remote: '對方', local: '我' }

function hhmm(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 離底部這麼近就視為「在看最新」，新內容進來自動捲到底。 */
const STICK_THRESHOLD_PX = 48

/** 即時逐字稿：新內容自動捲到底；使用者往上捲時暫停並顯示「回到最新」。 */
export function LiveTranscriptPanel({
  lines,
  interim,
  translations,
  display = 'bilingual',
  compact = false,
  micOnly = false,
}: {
  lines: TranscriptLine[]
  interim: Record<Who, string>
  translations?: Record<number, string>
  display?: CaptionDisplay
  compact?: boolean
  micOnly?: boolean
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [stick, setStick] = useState(true)

  useLayoutEffect(() => {
    const box = boxRef.current
    if (box && stick) box.scrollTop = box.scrollHeight
  }, [lines, interim, translations, display, stick])

  const onScroll = () => {
    const box = boxRef.current
    if (!box) return
    setStick(box.scrollHeight - box.scrollTop - box.clientHeight < STICK_THRESHOLD_PX)
  }

  const toLatest = () => {
    const box = boxRef.current
    if (box) box.scrollTop = box.scrollHeight
    setStick(true)
  }

  const translated = display === 'translated'
  const pending = (['remote', 'local'] as const).filter((w) => !translated && interim[w])
  const visible = translated ? lines.filter((line) => line.gap || translations?.[line.id]) : lines
  const rows = compact ? visible.slice(-3) : visible

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={boxRef}
        data-testid="live-transcript"
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto pr-1 text-sm leading-6"
        aria-live="polite"
      >
        {rows.length === 0 && pending.length === 0 && (
          <p className="m-0 py-6 text-center text-muted">
            {translated ? '等待新字幕翻譯…' : micOnly ? '等待現場發言…' : '等待對方說話…'}
          </p>
        )}
        {rows.map((l) =>
          l.gap ? (
            <p key={l.id} className="my-1 text-center text-xs text-warning">
              {l.text}
            </p>
          ) : (
            <p key={l.id} className="my-1.5 flex gap-2">
              <span className="w-10 shrink-0 text-xs leading-6 text-muted tabular-nums">{hhmm(l.at)}</span>
              <span
                className={`shrink-0 text-xs leading-6 font-medium ${l.who === 'local' ? 'text-accent-fg' : 'text-muted'}`}
              >
                {micOnly ? '現場' : whoLabel[l.who]}
              </span>
              <span className="min-w-0 flex-1 break-words">
                {!translated && l.text}
                {display !== 'original' && translations?.[l.id] && (
                  <span className="block text-accent-fg" aria-label="AI 翻譯">{translations[l.id]}</span>
                )}
              </span>
            </p>
          ),
        )}
        {pending.map((w) => (
          <p key={w} className="my-1.5 flex gap-2 text-muted">
            <span className="w-10 shrink-0" />
            <span className="shrink-0 text-xs leading-6 font-medium">{micOnly ? '現場' : whoLabel[w]}</span>
            <span className="min-w-0 flex-1 break-words italic">{interim[w]}</span>
          </p>
        ))}
      </div>
      {!stick && (
        <button
          type="button"
          onClick={toLatest}
          className="btn btn-secondary absolute bottom-2 left-1/2 h-8 -translate-x-1/2 rounded-full px-3 text-xs shadow"
        >
          <ArrowDown className="size-3.5" />
          回到最新
        </button>
      )}
    </div>
  )
}
