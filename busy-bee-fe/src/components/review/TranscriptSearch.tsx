import { Fragment } from 'react'
import { Bookmark, ChevronDown, ChevronUp, Search } from 'lucide-react'

import type { Filters } from './transcript'

export function TranscriptSearch({
  filters, onChange, speakers, name, current, count, onMove, hasLowConfidence,
}: {
  filters: Filters
  onChange: (filters: Filters) => void
  speakers: string[]
  name: (code: string) => string
  current: number
  count: number
  onMove: (direction: number) => void
  hasLowConfidence: boolean
}) {
  const chip = (active: boolean) =>
    `inline-flex items-center justify-center gap-1 rounded-lg border px-2 text-xs font-medium ${active
      ? 'border-accent bg-accent/10 text-accent-fg'
      : 'border-border text-muted hover:bg-surface-hover'}`

  return (
    <div className="sticky top-11 z-10 -mx-1 space-y-2 border-b border-border bg-surface px-1 py-2">
      <div className="flex items-center gap-1 rounded-lg border border-border pl-2 focus-within:border-accent">
        <Search aria-hidden className="size-4 shrink-0 text-muted" />
        <input
          type="search"
          aria-label="搜尋逐字稿"
          placeholder="搜尋逐字稿"
          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-base outline-none sm:text-sm"
          value={filters.query}
          onChange={(e) => onChange({ ...filters, query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && count > 0) onMove(e.shiftKey ? -1 : 1)
          }}
        />
        {filters.query.trim() && (
          <>
            <span role="status" className="text-xs text-muted tabular-nums">{count ? current + 1 : 0} / {count}</span>
            <button type="button" className="btn btn-ghost size-9 px-0" aria-label="上一筆" disabled={!count} onClick={() => onMove(-1)}>
              <ChevronUp className="size-4" />
            </button>
            <button type="button" className="btn btn-ghost size-9 px-0" aria-label="下一筆" disabled={!count} onClick={() => onMove(1)}>
              <ChevronDown className="size-4" />
            </button>
          </>
        )}
      </div>
      {speakers.length > 0 && (
        <div className="flex h-9 gap-2">
          <select
            aria-label="篩選講者"
            className="input h-full min-w-0 flex-1 px-1 text-sm"
            value={filters.speaker}
            onChange={(e) => onChange({ ...filters, speaker: e.target.value })}
          >
            <option value="">所有講者</option>
            {speakers.map((code) => <option key={code} value={code}>{name(code)}</option>)}
          </select>
          {hasLowConfidence && (
            <button type="button" className={chip(filters.low)} aria-pressed={filters.low} onClick={() => onChange({ ...filters, low: !filters.low })}>
              低信心
            </button>
          )}
          <button type="button" className={chip(filters.saved)} aria-pressed={filters.saved} onClick={() => onChange({ ...filters, saved: !filters.saved })}>
            <Bookmark className="size-3.5" />收藏
          </button>
        </div>
      )}
    </div>
  )
}

export function HighlightedText({ text, offsets, active, length }: {
  text: string
  offsets: number[]
  active: number
  length: number
}) {
  if (!offsets.length) return text
  return (
    <>
      {offsets.map((offset, i) => (
        <Fragment key={offset}>
          {text.slice(i ? offsets[i - 1] + length : 0, offset)}
          <mark
            aria-current={active === i ? 'true' : undefined}
            className={`scroll-mt-44 scroll-mb-24 rounded-sm ${active === i ? 'bg-amber-400 text-zinc-950' : 'bg-accent/20 text-fg'}`}
          >
            {text.slice(offset, offset + length)}
          </mark>
        </Fragment>
      ))}
      {text.slice(offsets[offsets.length - 1] + length)}
    </>
  )
}
