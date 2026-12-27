import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { useApiCall } from '../hooks/useApiCall'
import { useLibrary } from '../hooks/useLibrary'
import { projectHistory } from '../services/api/client'
import { prepareMeeting } from '../services/project'

type Props = {
  onSelect: (items: { title: string; text: string }[], projectId: string) => void
  initialId?: string
}

/** 只有明確選取的專案才能帶入過去會議。切換時立即清掉前一專案的暫存資料。 */
export function ProjectPicker({ onSelect, initialId = '' }: Props) {
  const { library, error, reload } = useLibrary()
  const [id, setId] = useState(initialId)
  const [message, setMessage] = useState('')
  const version = useRef(0)
  const call = useApiCall()

  const select = async (pid: string) => {
    const ticket = ++version.current
    setId(pid)
    onSelect([], pid)
    setMessage('')
    if (!pid) return
    setMessage('整理最近的會議…')
    try {
      const entries = await call(projectHistory, pid)
      if (version.current !== ticket) return
      onSelect(prepareMeeting(entries), pid)
      setMessage(entries.length ? '已帶入近期決議與未完成待辦，可從下方移除。' : '已套用專案背景與詞彙。')
    } catch {
      if (version.current === ticket) setMessage('未能載入歷史會議，仍會套用專案背景與詞彙。')
    }
  }

  const initialize = useEffectEvent((pid: string) => { void select(pid) })
  useEffect(() => {
    if (initialId) initialize(initialId)
    const epoch = version
    return () => { epoch.current++ }
  }, [initialId])

  if (error) return <button type="button" className="btn btn-secondary" onClick={reload}>{error}，重試</button>
  if (!library?.projects.length) return null
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm">
        專案
        <select className="input mt-1" value={id} onChange={(e) => void select(e.target.value || initialId)}>
          <option value="">{initialId ? '沿用排程設定' : '不帶入專案'}</option>
          {library.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <span className="text-xs text-muted" role="status">{message || '選擇專案可帶入背景、詞彙和最近五場會議的摘要。'}</span>
    </div>
  )
}
