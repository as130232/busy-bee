import { useState } from 'react'

import type { ActionItem, MeetingDetail } from '../../services/api/client'
import { formatClock } from '../../utils/format'
import { SummarySections } from '../SummarySections'
import { resolveSpeakerNames, speakerColor } from '../speakerColor'
import { DraftPanel } from './DraftPanel'
import { loadReview } from './storage'
import { speakerStats } from './transcript'

type AnalysisProps = {
  visible: boolean
  meeting: MeetingDetail
  userId: string
  items: ActionItem[]
  onSeek?: (seconds: number) => void
}

export function MeetingAnalysis({ visible, meeting, userId, items, onSeek }: AnalysisProps) {
  return (
    <article hidden={!visible} className="animate-fade-in space-y-5 rounded-xl border border-border bg-surface px-5 py-4">
      {visible && <Stats meeting={meeting} userId={userId} items={items} onSeek={onSeek} />}
      {(meeting.transcript?.trim() || meeting.transcriptSegments.length > 0) && <DraftPanel meetingId={meeting.id} />}
    </article>
  )
}

function Stats({ meeting, userId, items, onSeek }: Omit<AnalysisProps, 'visible'>) {
  const [self] = useState(() => loadReview(userId, meeting.id).self)
  const speakers = speakerStats(meeting.transcriptSegments)
  const order = speakers.map((speaker) => speaker.code)
  const names = meeting.speakerNames ?? {}
  const decisions = meeting.summarySections.filter((s) => s.type === 'decisions' || s.type === 'conclusions')
  const questions = meeting.summarySections.filter((s) => s.type === 'open_questions')
  const pending = items.filter((item) => !item.done)
  const missingOwner = new Set(pending.filter((item) => !item.assignee.trim()))
  const missingDate = new Set(pending.filter((item) => !item.dueText.trim() && !item.dueAt))
  const gaps = pending.filter((item) => missingOwner.has(item) || missingDate.has(item))
  const decisionCount = decisions.reduce((n, s) => n + s.items.length, 0)
  const questionCount = questions.reduce((n, s) => n + s.items.length, 0)
  return (
    <>
      <section className="space-y-3">
        <h2 className="m-0 text-sm font-semibold">發言分布</h2>
        <div className="flex gap-4 text-sm tabular-nums">
          <span>錄音 {meeting.durationSeconds > 0 ? formatClock(meeting.durationSeconds) : '時長未知'}</span>
          <span>{speakers.length ? `${speakers.length} 位講者` : '無講者資料'}</span>
        </div>
        {speakers.map(({ code, ms, percent }) => (
          <div key={code} className="flex items-center gap-2 text-xs tabular-nums">
            <span className={`w-1/4 truncate rounded-full px-2 py-1 font-medium ${speakerColor(code, order)}`}>
              {names[code]?.trim() || code}{self === code && '（我）'}
            </span>
            <div aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
            <span className="w-11 text-right">{percent.toFixed(1)}%</span>
            <span className="w-11 text-right text-muted">{formatClock(ms / 1000)}</span>
          </div>
        ))}
        {speakers.length > 0 && (
          <p className="m-0 text-xs text-muted">比例依各講者逐字稿段落時長加總估算，重疊發言分別計算。</p>
        )}
      </section>
      <section className="space-y-2 border-t border-border pt-4">
        <h2 className="m-0 text-sm font-semibold">會後追蹤</h2>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <Metric label="決議與結論" value={decisionCount} />
          <Metric label="未決事項" value={questionCount} />
          <Metric label="未完成待辦" value={`${pending.length} / ${items.length}`} />
        </div>
        <p className="m-0 text-xs leading-5 text-muted">
          摘要中列出的決議與未決事項僅供核對。未完成待辦中，{missingOwner.size} 項未指派，{missingDate.size} 項缺期限。
        </p>
        {gaps.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer py-1 font-medium text-accent-fg">查看 {gaps.length} 項待辦缺漏</summary>
            <ul className="m-0 space-y-2 pl-4">
              {gaps.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  {resolveSpeakerNames(item.description, names)}
                  <span className="ml-1 text-xs text-muted">
                    {missingOwner.has(item) && '未指派 '}{missingDate.has(item) && '缺期限'}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {decisionCount + questionCount > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer py-1 font-medium text-accent-fg">查看決議與未決事項</summary>
            <SummarySections sections={[...decisions, ...questions]} bare speakerNames={names} speakerOrder={order} onSeek={onSeek} />
          </details>
        )}
      </section>
    </>
  )
}

function Metric({ label, value }: { label: string, value: string | number }) {
  return (
    <div className="space-y-1 rounded-lg bg-bg px-2 py-2">
      <span className="block text-xs text-muted">{label}</span>
      <strong className="font-semibold tabular-nums">{value}</strong>
    </div>
  )
}
