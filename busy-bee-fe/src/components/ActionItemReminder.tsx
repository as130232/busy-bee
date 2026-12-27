import { useState } from 'react'
import { Bell, X } from 'lucide-react'

import { useApiCall } from '../hooks/useApiCall'
import { updateActionItemReminder, type ActionItem } from '../services/api/client'
import { formatDateTime, formatFileStamp } from '../utils/format'
import { Sheet } from './Sheet'

type Lead = ActionItem['remindBeforeMin']
const labels: Record<Lead, string> = {
  0: '到期當時',
  60: '提前 1 小時',
  1440: '提前 1 天',
  4320: '提前 3 天',
}

interface ReminderProps {
  item: ActionItem
  onSaved: (updated: ActionItem) => void
}

export function ActionItemReminder({ item, onSaved }: ReminderProps) {
  const [editing, setEditing] = useState(false)
  const due = item.dueAt && `${formatDateTime(item.dueAt)} 到期`
  if (item.done) return due ? <p className="mt-1 text-xs text-muted">{due}</p> : null
  return (
    <>
      <button
        type="button"
        className="mt-1 flex min-h-8 flex-wrap items-center gap-x-1 text-left text-xs text-muted hover:text-accent-fg"
        onClick={() => setEditing(true)}
      >
        <Bell className="size-3.5" />
        {due ? (
          <>
            <span>{due}</span>
            <span>· {labels[item.remindBeforeMin ?? 0]}提醒{item.remindedAt ? '（已處理）' : ''}</span>
          </>
        ) : '設定到期提醒'}
      </button>
      {editing && (
        <ReminderSheet item={item} onClose={() => setEditing(false)} onSaved={onSaved} />
      )}
    </>
  )
}

function ReminderSheet({ item, onSaved, onClose }: ReminderProps & { onClose: () => void }) {
  const call = useApiCall()
  const original = item.dueAt ? formatFileStamp(new Date(item.dueAt)).replace(' ', 'T') : ''
  const [at, setAt] = useState(original)
  const [lead, setLead] = useState<Lead>(item.remindBeforeMin ?? 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // 保留服務端原本的秒數，避免只改提前量卻被當作新到期時間，再發一次。
  const dueAt = new Date(at === original && item.dueAt ? item.dueAt : at)
  const remindAt = dueAt.getTime() - lead * 60_000
  const alreadySent = item.remindedAt && at === original
  const valid = dueAt.getTime() > Date.now()

  const save = async () => {
    if (saving || !valid) return
    setSaving(true)
    setError('')
    try {
      const { actionItem } = await call(updateActionItemReminder, item.id, dueAt.toISOString(), lead)
      onSaved(actionItem)
      onClose()
    } catch {
      setError('無法儲存提醒，請確認待辦仍未完成，並選擇未來的到期時間。')
      setSaving(false)
    }
  }

  return (
    <Sheet onClose={() => { if (!saving) onClose() }}>
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-base font-semibold">待辦提醒</h2>
        <button type="button" className="btn btn-ghost size-9 p-0" disabled={saving} aria-label="關閉" onClick={onClose}>
          <X className="size-4" />
        </button>
      </div>
      <p className="m-0 line-clamp-2 text-sm">{item.description}</p>
      <label className="text-sm">到期時間
        <input type="datetime-local" className="input mt-1 w-full" value={at} disabled={saving} onChange={(e) => setAt(e.target.value)} />
      </label>
      <label className="text-sm">提醒時間
        <select className="input mt-1 w-full" value={lead} disabled={saving} onChange={(e) => setLead(Number(e.target.value) as Lead)}>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p className="m-0 text-xs text-muted" role="status">
        {alreadySent ? '這次提醒已處理。只改提前量不會重送，變更到期時間才會重新排程。'
          : !valid ? '請選擇未來的到期時間。'
          : remindAt <= Date.now() ? '預定提醒時間已過，儲存後會在下一輪檢查時提醒。'
          : `預計於 ${formatDateTime(remindAt)} 提醒一次。`}
      </p>
      <p className="m-0 text-xs text-muted">請在設定頁開啟推播通知，才能收到提醒。</p>
      {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
      <button type="button" className="btn btn-primary" disabled={saving || !valid} onClick={() => void save()}>
        {saving ? '儲存中…' : '儲存提醒'}
      </button>
    </Sheet>
  )
}
