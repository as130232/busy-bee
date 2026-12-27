import { useEffect, useState } from 'react'
import { ListFilter, X } from 'lucide-react'

import { useApiCall } from '../hooks/useApiCall'
import { getLibrary, listMeetings, type Meeting, type Project } from '../services/api/client'
import { formatDateTime, formatFileStamp } from '../utils/format'
import { Sheet } from './Sheet'

interface ScopeProps {
  ids?: string[]
  onChange: (ids?: string[]) => void
  disabled: boolean
}

export function QuestionScope({ ids, onChange, disabled }: ScopeProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn btn-secondary self-start text-sm" disabled={disabled} onClick={() => setOpen(true)}>
        <ListFilter className="size-4" />提問範圍 · {ids ? `已選 ${ids.length} 場` : '全部會議'}
      </button>
      {open && (
        <ScopeSheet
          ids={ids}
          onClose={() => setOpen(false)}
          onChange={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

/** 篩選只影響待套用的選取範圍。清空勾選或沒有符合條件的會議時，禁止套用。 */
function ScopeSheet({ ids, onChange, onClose }: Omit<ScopeProps, 'disabled'> & { onClose: () => void }) {
  const call = useApiCall()
  const [meetings, setMeetings] = useState<Meeting[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState('')
  const [filters, setFilters] = useState({ project: '', tag: '', from: '', to: '' })
  const [selected, setSelected] = useState(ids)

  useEffect(() => {
    let active = true
    Promise.all([call(listMeetings), call(getLibrary)]).then(([list, library]) => {
      if (!active) return
      setMeetings(list.meetings)
      setProjects(library.projects)
    }).catch(() => {
      if (active) setError('無法載入會議範圍，請關閉後再試。')
    })
    return () => { active = false }
  }, [call])

  const changeFilter = (key: keyof typeof filters, value: string) => {
    setFilters({ ...filters, [key]: value })
    setSelected(undefined)
  }
  const tags = [...new Set(meetings?.flatMap((m) => m.tags))].sort()
  const matches = meetings?.filter((m) => {
    const date = formatFileStamp(new Date(m.createdAt)).slice(0, 10)
    return (!filters.project || m.projectId === filters.project)
      && (!filters.tag || m.tags.includes(filters.tag))
      && (!filters.from || date >= filters.from)
      && (!filters.to || date <= filters.to)
  }) ?? []
  const checked = matches.map((m) => m.id).filter((id) => !selected || selected.includes(id))
  const all = matches.length === checked.length

  return (
    <Sheet onClose={onClose} className="max-h-[88dvh] overflow-y-auto">
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-base font-semibold">提問範圍</h2>
        <button type="button" className="btn btn-ghost size-11 p-0" aria-label="關閉" onClick={onClose}><X className="size-4" /></button>
      </div>
      <p className="m-0 text-xs text-muted">從最近 100 場中篩選。更改篩選條件會全選符合的會議，套用新範圍會開始新對話。</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {!meetings && !error && <p role="status" className="text-sm text-muted">載入會議中…</p>}
      {meetings && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2 text-xs [&>label]:min-w-0">
            <label>專案
              <select className="input mt-1 w-full" value={filters.project} onChange={(e) => changeFilter('project', e.target.value)}>
                <option value="">所有專案</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            <label>標籤
              <select className="input mt-1 w-full" value={filters.tag} onChange={(e) => changeFilter('tag', e.target.value)}>
                <option value="">所有標籤</option>
                {tags.map((tag) => <option key={tag}>{tag}</option>)}
              </select>
            </label>
            <label>起始日期<input className="input mt-1 min-w-0 w-full" type="date" value={filters.from} onChange={(e) => changeFilter('from', e.target.value)} /></label>
            <label>結束日期<input className="input mt-1 min-w-0 w-full" type="date" value={filters.to} onChange={(e) => changeFilter('to', e.target.value)} /></label>
          </div>
          {matches.length ? (
            <>
              <div className="flex items-center justify-between text-sm">
                <span>已選 {checked.length} / {matches.length} 場</span>
                <button type="button" className="btn btn-ghost" onClick={() => setSelected(all ? [] : undefined)}>{all ? '取消全選' : '全選'}</button>
              </div>
              <div className="max-h-[35dvh] min-h-20 divide-y divide-border overflow-y-auto">
                {matches.map((m) => (
                  <label key={m.id} className="flex cursor-pointer items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      checked={checked.includes(m.id)}
                      onChange={(e) => setSelected(e.target.checked ? [...checked, m.id] : checked.filter((id) => id !== m.id))}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{m.title}</span>
                      <span className="text-xs text-muted">{formatDateTime(m.createdAt)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </>
          ) : <p role="status" className="text-center text-sm text-muted">沒有符合條件的會議</p>}
        </>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary" onClick={() => onChange()}>全部會議</button>
        <button type="button" className="btn btn-primary flex-1" disabled={!checked.length || checked.length > 100} onClick={() => onChange(checked)}>
          套用 {checked.length} 場
        </button>
      </div>
    </Sheet>
  )
}
