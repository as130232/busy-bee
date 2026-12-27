import { HardDriveUpload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { MIN_AUDIO_BYTES } from '../hooks/useRecorder'
import { claimDraft, listDrafts, type RecordingBackup, type RecordingDraft } from '../recording/backup'
import { languageLabels, scenarioLabels } from '../services/api/client'
import { auth } from '../services/firebase'
import { formatDateTime } from '../utils/format'
import { Sheet } from './Sheet'

/** 只讀取清單；按下救回後才將單一錄音組回記憶體。 */
export function RecordingRecovery({
  ownerId,
  onRecover,
}: {
  ownerId: string
  onRecover: (file: File, backup: RecordingBackup) => void
}) {
  const [drafts, setDrafts] = useState<RecordingDraft[]>([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const mounted = useRef(false)
  const handling = useRef(false)

  useEffect(() => {
    mounted.current = true
    const refresh = () => {
      listDrafts(ownerId).then((rows) => {
        if (mounted.current && !handling.current) setDrafts(rows)
      }).catch(() => {}) // 無本機儲存能力時，錄音中另有警告。
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      mounted.current = false
      window.removeEventListener('focus', refresh)
    }
  }, [ownerId])

  const handle = async (draft: RecordingDraft, discard: boolean) => {
    if (handling.current || auth.currentUser?.uid !== ownerId) return
    if (discard && !window.confirm(`確定捨棄 ${formatDateTime(draft.startedAt)} 的錄音嗎？本機備份將永久刪除。`)) return
    handling.current = true
    setBusy(true)
    setError('')
    let backup: RecordingBackup | undefined
    try {
      const claimed = await claimDraft(ownerId, draft.id)
      backup = claimed
      if (!mounted.current || auth.currentUser?.uid !== ownerId) return
      if (discard) {
        await claimed.remove()
        setDrafts((rows) => rows.filter((d) => d.id !== draft.id))
      } else {
        const file = await claimed.file()
        if (!mounted.current || auth.currentUser?.uid !== ownerId) return
        onRecover(file, claimed)
        backup = undefined // 由上傳流程接手釋放
      }
    } catch (e) {
      await backup?.release()
      backup = undefined
      setError(e instanceof Error && !(e instanceof DOMException) ? e.message : '無法處理本機備份，請稍後再試。')
      await listDrafts(ownerId).then(setDrafts).catch(() => {})
    } finally {
      await backup?.release()
      handling.current = false
      setBusy(false)
    }
  }

  if (!drafts.length && !error) return null
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        <HardDriveUpload className="size-4" />救回未上傳的錄音（{drafts.length}）
      </button>
      {open && (
        <Sheet className="max-h-[80dvh] overflow-y-auto" onClose={() => {
          if (!handling.current) {
            setOpen(false)
            setError('')
          }
        }}>
          <h2 className="m-0 text-base font-semibold">本機錄音備份</h2>
          <p className="m-0 text-sm text-muted">中斷前的最後幾秒可能未存入。上傳成功後會刪除此裝置的備份。</p>
          {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
          {drafts.map((draft) => (
            <div key={draft.id} className="border-t border-border pt-3">
              <p className="m-0 text-sm font-medium">{formatDateTime(draft.startedAt)}</p>
              <p className="my-1 text-xs text-muted">
                {scenarioLabels[draft.scenario]} · {languageLabels[draft.language]} · {Math.ceil(draft.bytes / 1024)} KB
                {draft.bytes < MIN_AUDIO_BYTES && ' · 錄音過短，無法上傳'}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void handle(draft, true)}>捨棄</button>
                <button type="button" className="btn btn-primary flex-1" disabled={busy || draft.bytes < MIN_AUDIO_BYTES} onClick={() => void handle(draft, false)}>
                  救回並上傳
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setOpen(false); setError('') }}>稍後處理</button>
        </Sheet>
      )}
    </>
  )
}
