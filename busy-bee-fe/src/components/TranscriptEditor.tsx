import { useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Pencil, Play, Replace, Sparkles } from 'lucide-react'

import {
  editMeetingSegment,
  updateMeetingSpeakers,
  type MeetingDetail,
  type TranscriptSegment,
} from '../services/api/client'
import { useApiCall } from '../hooks/useApiCall'
import { formatClock } from '../utils/format'
import { Sheet } from './Sheet'
import { speakerColor } from './speakerColor'
import { TranscriptReplaceSheet } from './TranscriptReplaceSheet'
import { SegmentAssistant } from './review/SegmentAssistant'
import { HighlightedText, TranscriptSearch } from './review/TranscriptSearch'
import { loadNames, loadReview, segmentId, storeNames, storeReview, type Review } from './review/storage'
import { nearestSegment, searchTranscript, type Filters } from './review/transcript'

const all: Filters = { query: '', speaker: '', low: false, saved: false }

type EditorProps = {
  meeting: MeetingDetail
  userId?: string
  timeMs?: number | null
  onUpdated: (m: MeetingDetail) => void
  /** 全部取代完成（摘要與行動項可能也變了，頁面需重新載入）。 */
  onReplaced?: () => void
  onSeek?: (seconds: number) => void
}

export function TranscriptEditor(props: EditorProps) {
  return <Editor key={`${props.userId}:${props.meeting.id}`} {...props} />
}

function Editor({
  meeting, userId = '', timeMs = null, onUpdated, onReplaced, onSeek,
}: EditorProps) {
  const [editing, setEditing] = useState<string | null>(null)
  const [replacing, setReplacing] = useState(false)
  const [review, setReview] = useState(() => loadReview(userId, meeting.id))
  const [warning, setWarning] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [filters, setFilters] = useState(all)
  const [cursor, setCursor] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  const names = meeting.speakerNames ?? {}
  const displayName = (code: string) => (names[code]?.trim() || code) + (review.self === code ? '（我）' : '')
  const structured = meeting.transcriptSegments.length > 0
  const order = useMemo(() => [...new Set(meeting.transcriptSegments.map((s) => s.speaker))], [meeting.transcriptSegments])
  // 舊會議沒有分段資料，仍可搜尋和選取原文，但不提供段落修改或時間碼。
  const segments: TranscriptSegment[] = useMemo(() => structured ? meeting.transcriptSegments : [
    { speaker: '', text: meeting.transcript, startMs: 0, endMs: 0, manuallyEdited: false },
  ], [meeting.transcriptSegments, meeting.transcript, structured])
  const chosen = selected === null ? null : segments[selected]
  // 一次建立收藏索引，避免長逐字稿每一列都掃過整份學習收藏。
  const bookmarks = useMemo(() => new Set(review.bookmarks), [review.bookmarks])
  const studied = useMemo(() => new Set(review.cards.map((card) => card.segmentId)), [review.cards])
  const saved = useMemo(() => new Set([...bookmarks, ...studied]), [bookmarks, studied])
  const { rows, count } = useMemo(() => searchTranscript(segments, filters, saved), [segments, filters, saved])
  const current = count > 0 ? cursor % count : 0
  const target = useMemo(() => nearestSegment(segments, timeMs), [segments, timeMs])

  useEffect(() => {
    if (target >= 0) list.current?.querySelector('[data-target]')?.scrollIntoView?.({ block: 'center' })
  }, [target])

  useEffect(() => {
    if (count) list.current?.querySelector('mark[aria-current]')?.scrollIntoView?.({ block: 'center' })
  }, [current, filters, count])

  const save = (next: Review) => {
    const ok = storeReview(userId, meeting.id, next)
    if (ok) setReview(next)
    setWarning(ok ? '' : '無法儲存本機資料，請檢查裝置的儲存空間。')
    return ok
  }

  return (
    <div className="flex flex-col gap-3">
      {order.length === 1 && (
        <p className="m-0 rounded-lg border border-border bg-surface px-3 py-2 text-xs leading-5 text-muted">
          只偵測到一位講者。若實際為多人，可能因音色相近或錄音條件，未能自動分離。
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {order.map((code) => (
          <button
            key={code}
            type="button"
            className={`inline-flex min-w-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${speakerColor(code, order)}`}
            onClick={() => setEditing(code)}
          >
            <span className="truncate">{displayName(code)}</span>
            <Pencil className="size-3 shrink-0 opacity-60" />
          </button>
        ))}
        {meeting.status === 'completed' && structured && (
          <button
            type="button"
            className="ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-muted hover:bg-surface-hover hover:text-fg"
            onClick={() => setReplacing(true)}
          >
            <Replace className="size-3.5" />
            尋找與取代
          </button>
        )}
        {!structured && meeting.status === 'completed' && (
          <button type="button" className="btn btn-secondary h-9" onClick={() => setSelected(0)}>
            <Sparkles className="size-4" />選取原文提問或翻譯
          </button>
        )}
      </div>
      <TranscriptSearch
        filters={filters}
        onChange={(next) => { setFilters(next); setCursor(0) }}
        speakers={order}
        name={displayName}
        current={current}
        count={count}
        onMove={(step) => setCursor((current + step + count) % count)}
        hasLowConfidence={filters.low || segments.some((s) => s.lowConfidence)}
      />
      {warning && <p role="alert" className="m-0 text-xs text-danger">{warning}</p>}
      {!rows.length && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          找不到符合的段落
          <button type="button" className="btn btn-secondary h-9" onClick={() => setFilters(all)}>清除篩選</button>
        </div>
      )}
      <div className="flex flex-col gap-4" ref={list}>
        {rows.map(({ segment, index, offsets, first }) => {
          const highlighted = <HighlightedText text={segment.text} offsets={offsets} active={current - first} length={filters.query.trim().length} />
          if (!structured) return <p key="text" className="m-0 text-sm leading-7 wrap-anywhere whitespace-pre-wrap">{highlighted}</p>
          const id = segmentId(segment)
          const bookmarked = bookmarks.has(id)
          return (
            <SegmentRow
              key={index}
              meetingId={meeting.id}
              index={index}
              seg={segment}
              target={index === target && !filters.query.trim()}
              speakerName={displayName(segment.speaker)}
              colorClass={speakerColor(segment.speaker, order)}
              onSeek={onSeek}
              onUpdated={onUpdated}
              bookmarked={bookmarked}
              onBookmark={() => save({
                ...review,
                bookmarks: bookmarked ? review.bookmarks.filter((v) => v !== id) : [...review.bookmarks, id],
              })}
              hasCards={studied.has(id)}
              onAssist={meeting.status === 'completed' ? () => setSelected(index) : undefined}
            >
              {highlighted}
            </SegmentRow>
          )
        })}
      </div>

      {chosen && (
        <SegmentAssistant
          key={segmentId(chosen)}
          id={segmentId(chosen)}
          meetingId={meeting.id}
          label={structured ? `${displayName(chosen.speaker)} · ${formatClock(chosen.startMs / 1000)}` : '逐字稿'}
          text={chosen.text}
          cards={review.cards.filter((c) => c.segmentId === segmentId(chosen))}
          onChange={(cards) => save({
            ...review,
            cards: [...review.cards.filter((c) => c.segmentId !== segmentId(chosen)), ...cards],
          })}
          onClose={() => setSelected(null)}
        />
      )}

      {replacing && (
        <TranscriptReplaceSheet
          meeting={meeting}
          onClose={() => setReplacing(false)}
          onDone={(m) => {
            onUpdated(m)
            onReplaced?.()
            setReplacing(false)
          }}
        />
      )}

      {editing && (
        <SpeakerRenameSheet
          meetingId={meeting.id}
          code={editing}
          current={names[editing]?.trim() || editing}
          existingNames={names}
          history={loadNames(userId)}
          isSelf={review.self === editing}
          onClose={() => setEditing(null)}
          onUpdated={(m, self, history) => {
            if (m) onUpdated(m)
            if (self || review.self === editing) save({ ...review, self: self ? editing : '' })
            if (!storeNames(userId, history)) setWarning('無法在本機記住講者名稱。')
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

/** 單段逐字稿：標頭可跳播、✏️ 可就地修正文字（PATCH /meetings/:id/transcript）。 */
function SegmentRow({
  meetingId,
  index,
  seg,
  speakerName,
  colorClass,
  onSeek,
  onUpdated,
  children,
  target,
  bookmarked,
  onBookmark,
  hasCards,
  onAssist,
}: {
  meetingId: string
  index: number
  seg: TranscriptSegment
  speakerName: string
  colorClass: string
  onSeek?: (seconds: number) => void
  onUpdated: (m: MeetingDetail) => void
  children: React.ReactNode
  target: boolean
  bookmarked: boolean
  onBookmark: () => void
  hasCards: boolean
  onAssist?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(seg.text)
  const [busy, setBusy] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const call = useApiCall()

  const save = async () => {
    const next = draft.trim()
    if (!next || next === seg.text) {
      setEditing(false)
      setDraft(seg.text)
      return
    }
    setBusy(true)
    try {
      const { meeting } = await call(editMeetingSegment, meetingId, index, next)
      onUpdated(meeting)
      setEditing(false)
    } catch {
      setDraft(seg.text) // 失敗還原
    } finally {
      setBusy(false)
    }
  }

  const time = formatClock(seg.startMs / 1000)
  const heading = (
    <>
      <span className="shrink-0 font-mono text-micro tabular-nums text-muted">{time}</span>
      <span className={`truncate rounded-full px-2 py-0.5 text-xs font-medium ${colorClass}`}>{speakerName}</span>
    </>
  )
  return (
    <div data-target={target || undefined} className={`flex scroll-mt-44 scroll-mb-24 flex-col gap-1 ${target ? 'rounded-lg bg-accent/10 ring-4 ring-accent/10' : ''}`}>
      <div className="flex flex-wrap items-center gap-1">
        {onSeek ? (
          <button
            type="button"
            className="group -mx-1 flex min-w-24 flex-1 items-center gap-2 rounded-md px-1 py-1.5 hover:bg-surface-hover"
            onClick={() => onSeek(seg.startMs / 1000)}
            aria-label={`從 ${time} 播放`}
          >
            {heading}
            <Play className="size-3.5 shrink-0 text-muted group-hover:text-accent" />
          </button>
        ) : <div className="flex min-w-24 flex-1 items-center gap-2">{heading}</div>}
        {seg.lowConfidence && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-micro text-amber-700 dark:text-amber-400">低信心</span>}
        {seg.originalText && (
          <button
            type="button"
            className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-micro text-accent-fg"
            onClick={() => setShowOriginal(true)}
          >
            AI 已校正
          </button>
        )}
        <button
          type="button"
          className={`btn btn-ghost size-9 px-0 ${bookmarked ? 'text-accent-fg' : 'text-muted'}`}
          aria-label={`收藏 ${time} 段落`}
          aria-pressed={bookmarked}
          onClick={onBookmark}
        >
          <Bookmark className="size-4" fill={bookmarked ? 'currentColor' : 'none'} />
        </button>
        {onAssist && (
          <button
            type="button"
            className={`btn btn-ghost size-9 px-0 ${hasCards ? 'text-accent-fg' : 'text-muted'}`}
            title="提問、翻譯、英文表達建議"
            aria-label={`${time} 段落助手${hasCards ? '，已有學習收藏' : ''}`}
            onClick={onAssist}
          >
            <Sparkles className="size-4" fill={hasCards ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            className="input min-h-[4.5rem] leading-7"
            value={draft}
            disabled={busy}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDraft(seg.text)
                setEditing(false)
              }
            }}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary h-9"
              disabled={busy}
              onClick={() => {
                setDraft(seg.text)
                setEditing(false)
              }}
            >
              取消
            </button>
            <button type="button" className="btn btn-primary h-9" disabled={busy} onClick={() => void save()}>
              {busy ? '儲存中…' : '儲存'}
            </button>
          </div>
        </div>
      ) : (
        <p className="m-0 text-sm leading-7 wrap-anywhere">
          {children}
          <button
            type="button"
            className="ml-1 inline-flex translate-y-0.5 text-muted transition-colors hover:text-accent"
            aria-label="修正文字"
            onClick={() => {
              setDraft(seg.text)
              setEditing(true)
            }}
          >
            <Pencil className="size-3.5" />
          </button>
        </p>
      )}

      {showOriginal && (
        <Sheet onClose={() => setShowOriginal(false)}>
          <h2 className="m-0 text-base font-semibold">校正前原文</h2>
          <p className="mt-2 text-sm leading-7 text-muted">{seg.originalText}</p>
          <button type="button" className="btn btn-secondary mt-3 h-10 w-full" onClick={() => setShowOriginal(false)}>
            關閉
          </button>
        </Sheet>
      )}
    </div>
  )
}

/** 講者改名底部彈窗（PATCH /meetings/:id/speakers）。 */
function SpeakerRenameSheet({
  meetingId,
  code,
  current,
  existingNames,
  history,
  isSelf,
  onClose,
  onUpdated,
}: {
  meetingId: string
  code: string
  current: string
  existingNames: Record<string, string>
  history: string[]
  isSelf: boolean
  onClose: () => void
  onUpdated: (m: MeetingDetail | null, self: boolean, history: string[]) => void
}) {
  const [draft, setDraft] = useState(current === code ? '' : current)
  const [self, setSelf] = useState(isSelf)
  const [names, setNames] = useState(history)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const call = useApiCall()

  const save = async () => {
    const next = draft.trim()
    // 只改「這是我」或候選清單時，避免把舊的講者名稱覆寫回伺服器。
    if (next === (existingNames[code]?.trim() ?? '')) {
      onUpdated(null, self, names)
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const merged = { ...existingNames }
      if (next) merged[code] = next
      else delete merged[code]
      const { meeting } = await call(updateMeetingSpeakers, meetingId, merged)
      // 若改名期間登出或切換會議，不把名稱寫回已清除的本機資料。
      if (mounted.current) onUpdated(meeting, self, next ? [next, ...names.filter((name) => name !== next)] : names)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '更新失敗')
      setBusy(false)
    }
  }

  return (
    <Sheet onClose={() => { if (!busy) onClose() }} className="max-h-[85dvh] overflow-y-auto">
      <p className="m-0 text-sm font-medium">重新命名講者 {code}</p>
      <input
        className="input h-10"
        aria-label="講者名稱"
        value={draft}
        placeholder={`例如 Ben（留空還原為 ${code}）`}
        disabled={busy}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save()
          if (e.key === 'Escape') onClose()
        }}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} disabled={busy} />
        這是我（限本場）
      </label>
      <p className="m-0 text-xs leading-5 text-muted">這台裝置會記住最近使用的講者名稱，登出後清除。</p>
      {names.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {names.map((name) => (
            <button type="button" className="btn btn-secondary h-8 max-w-full px-2 text-xs" key={name} disabled={busy} onClick={() => setDraft(name)}>
              <span className="truncate">{name}</span>
            </button>
          ))}
          <button type="button" className="btn btn-ghost h-8 px-1 text-xs" disabled={busy} onClick={() => setNames([])}>
            清除候選
          </button>
        </div>
      )}
      {err && <p className="m-0 text-xs text-danger">{err}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary flex-1" onClick={onClose} disabled={busy}>
          取消
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={() => void save()} disabled={busy}>
          {busy ? '儲存中…' : '儲存'}
        </button>
      </div>
    </Sheet>
  )
}
