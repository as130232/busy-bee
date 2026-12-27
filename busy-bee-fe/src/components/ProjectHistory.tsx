import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useApiCall } from '../hooks/useApiCall'
import { assistMeeting } from '../services/assist'
import { prepareMeeting } from '../services/project'
import { projectHistory, type HistoryEntry } from '../services/api/client'

export function ProjectHistory({ projectId }: { projectId: string }) {
  const [rows, setRows] = useState<HistoryEntry[]>()
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [comparing, setComparing] = useState(false)
  const [comparison, setComparison] = useState('')
  const call = useApiCall()
  useEffect(() => {
    let active = true
    setRows(undefined)
    setFailed(false)
    call(projectHistory, projectId)
      .then((entries) => { if (active) setRows(entries) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [call, projectId])

  if (failed) return <p role="alert" className="text-sm text-danger">無法讀取專案歷史</p>
  if (!rows) return <p role="status" className="text-sm text-muted">正在整理歷史決議…</p>
  if (!rows.length) return <p className="text-sm text-muted">還沒有已完成的會議，從紀錄詳情加入專案即可在這裡追蹤決議。</p>
  const needle = query.trim().toLowerCase()
  const matches = rows.filter((e) => [
    e.title, e.summary, ...e.pending,
    ...e.sections.flatMap((s) => s.items.map((p) => [p.heading, p.text].join(' '))),
  ].some((text) => text.toLowerCase().includes(needle)))
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">歷史決議與待追蹤事項</h3>
      <input className="input" aria-label="搜尋專案歷史" placeholder="搜尋最近 30 場已完成的會議" value={query} disabled={comparing} onChange={(e) => { setQuery(e.target.value); setComparison('') }} />
      {matches.length >= 2 && (
        <button className="btn btn-secondary" type="button" disabled={comparing} onClick={async () => {
          setComparing(true)
          try {
            const input = prepareMeeting(matches)[0].text
            const result = await assistMeeting(matches[0].meetingId, 'document', input,
              '依提供的最近五場以內的專案紀錄，由舊至新比較同一議題的決議。標示日期、會議標題、前後變更、仍待確認處。沒有明確推翻的決議不可自行認定變更。')
            setComparison(result)
          } catch {
            setComparison('無法比對決議，請稍後重試。')
          } finally {
            setComparing(false)
          }
        }}>{comparing ? '正在比對…' : 'AI 比對最近 ' + Math.min(5, matches.length) + ' 場決議'}</button>
      )}
      {comparison && <p className="m-0 rounded-xl bg-bg p-3 text-sm whitespace-pre-wrap" role="status">{comparison}</p>}
      {!matches.length && <p className="text-sm text-muted">沒有符合的議題</p>}
      {matches.map((m) => (
        <article key={m.meetingId} className="flex flex-col gap-2 border-l-2 border-accent/60 pl-3 text-sm break-words">
          <time className="text-xs text-muted">{new Date(m.date).toLocaleDateString('zh-TW')}</time>
          <Link className="font-semibold text-accent-fg" to={'/meetings/' + m.meetingId}>{m.title}</Link>
          {m.summary && <p className="m-0">{m.summary}</p>}
          {m.sections.map((s) => (
            <div key={s.type}>
              <p className="m-0 text-xs text-muted">{s.title}</p>
              {s.items.map((point, i) => (
                <Link className="block py-1 hover:underline" key={i}
                  to={'/meetings/' + m.meetingId + (point.startMs == null ? '' : '?t=' + point.startMs)}>
                  {point.heading && <strong>{point.heading}　</strong>}{point.text}
                </Link>
              ))}
            </div>
          ))}
          {m.pending.map((task, i) => <p className="m-0 text-warning" key={i}>待辦　{task}</p>)}
        </article>
      ))}
    </section>
  )
}
