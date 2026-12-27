import { useState } from 'react'
import { useApiCall } from '../hooks/useApiCall'
import { useLibrary } from '../hooks/useLibrary'
import { assignProject, deleteAudio, renameMeeting, type MeetingDetail } from '../services/api/client'

export function MeetingTools({ meeting, onChanged }: { meeting: MeetingDetail; onChanged?: (projectId?: string) => void }) {
  const { library, error, reload } = useLibrary()
  const call = useApiCall()
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [feedback, setFeedback] = useState('')
  const project = library?.projects.find((p) => p.id === meeting.projectId)

  const update = async (projectId?: string) => {
    if (busy) return
    setBusy(true)
    setFeedback('')
    try {
      if (projectId === undefined) await call(deleteAudio, meeting.id)
      else await call(assignProject, meeting.id, projectId)
      setFeedback(projectId === undefined ? '已刪除音檔，保留文字。' : '專案已更新。')
      setConfirm(false)
      onChanged?.(projectId)
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : '更新失敗，請稍後再試')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">{project?.name ?? '專案'}{meeting.status === 'completed' ? ' · 音檔管理' : '管理'}</summary>
      <div className="mt-3 flex flex-col gap-3">
        {meeting.suggestedTitle && meeting.suggestedTitle !== meeting.title && (
          <button type="button" className="btn btn-secondary h-auto whitespace-normal py-2" disabled={busy}
            onClick={async () => {
              if (!meeting.suggestedTitle || busy) return
              setBusy(true)
              try {
                await call(renameMeeting, meeting.id, meeting.suggestedTitle)
                onChanged?.()
              } catch {
                setFeedback('採用標題失敗，請稍後再試。')
              } finally {
                setBusy(false)
              }
            }}>採用 AI 建議標題「{meeting.suggestedTitle}」</button>
        )}
        {error && <button className="btn btn-secondary" onClick={reload}>{error}，重試</button>}
        {library && (library.projects.length > 0 ? (
          <label>
            所屬專案
            <select className="input mt-1" value={project?.id ?? ''} disabled={busy} onChange={(e) => void update(e.target.value)}>
              <option value="">未分類</option>
              {library.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        ) : <span className="text-xs text-muted">可到設定建立專案，再將會議加入專案。</span>)}
        {meeting.status === 'completed' && (meeting.audioDeleted ? (
          <span className="text-muted">只保留文字紀錄</span>
        ) : (
          <>
            {meeting.audioExpiresAt && <span>音檔預定於 {new Date(meeting.audioExpiresAt).toLocaleString('zh-TW')} 後清除。</span>}
            {confirm ? (
              <div className="flex flex-col gap-2">
                <p className="m-0 text-danger">永久刪除音檔後，仍可查看文字，但不能播放或再用 AI 重聽校正。</p>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setConfirm(false)}>取消</button>
                  <button type="button" className="btn btn-secondary text-danger" disabled={busy} onClick={() => void update()}>確認刪除音檔</button>
                </div>
              </div>
            ) : <button type="button" className="btn btn-secondary text-danger" disabled={busy} onClick={() => setConfirm(true)}>只刪除音檔</button>}
          </>
        ))}
        {feedback && <span role="status">{feedback}</span>}
      </div>
    </details>
  )
}
