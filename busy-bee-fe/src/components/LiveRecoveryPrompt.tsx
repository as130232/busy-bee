import { useEffect, useState, useSyncExternalStore } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { HardDriveUpload, LoaderCircle } from 'lucide-react'

import { defaultRecoveryDeps, recordingStore } from '../live/defaults'
import { discardRecovered, uploadRecovered } from '../live/recovery'
import type { StoredSession } from '../live/recordingStore'
import { auth } from '../services/firebase'
import { formatDateTime } from '../utils/format'
import { Sheet } from './Sheet'

const subscribe = (refresh: () => void) => onAuthStateChanged(auth, refresh)
const currentOwner = () => auth.currentUser?.uid

/** 切換登入帳號時同步卸載舊提示，不讓前一次非同步讀取帶入其他帳號的標題或筆記。 */
export function LiveRecoveryPrompt() {
  const ownerId = useSyncExternalStore(subscribe, currentOwner)
  return ownerId ? <OwnedRecoveryPrompt key={ownerId} ownerId={ownerId} /> : null
}

function OwnedRecoveryPrompt({ ownerId }: { ownerId: string }) {
  const [pending, setPending] = useState<StoredSession[]>([])
  const [percent, setPercent] = useState<number | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (typeof indexedDB === 'undefined') return
    let cancelled = false
    recordingStore
      .list()
      .then((rows) => {
        if (!cancelled && currentOwner() === ownerId) setPending(rows.filter((row) => row.ownerId === ownerId))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [ownerId])

  const current = pending[0]
  if (!current) return null
  const busy = percent !== null || discarding

  const next = () => {
    setPending((p) => p.slice(1))
    setPercent(null)
    setError(null)
    setConfirm(false)
  }

  const upload = async () => {
    setError(null)
    setPercent(0)
    try {
      await uploadRecovered(defaultRecoveryDeps(), current, setPercent)
      next()
    } catch (e) {
      setPercent(null)
      setError(e instanceof Error ? e.message : '上傳失敗')
    }
  }

  const discard = async () => {
    setDiscarding(true)
    setError(null)
    try {
      await discardRecovered(defaultRecoveryDeps(), current)
      next()
    } catch {
      setError('無法捨棄這場會議。錄音備份仍保留，請稍後重試。')
    } finally {
      setDiscarding(false)
    }
  }

  return (
    <Sheet onClose={() => { if (!busy) setPending([]) }}>
      <h2 className="m-0 flex items-center gap-2 text-base font-semibold">
        <HardDriveUpload className="size-5 text-accent" />
        有一場未完成的即時會議
      </h2>
      <p className="m-0 text-sm">
        「{current.title}」（{formatDateTime(current.startedAt)}）的錄音保存在這台裝置，還沒上傳。
      </p>
      {percent !== null && (
        <p className="m-0 flex items-center gap-1.5 text-xs text-muted">
          <LoaderCircle className="size-3.5 animate-spin" />
          上傳中… {percent}%
        </p>
      )}
      {error && <p role="alert" className="m-0 text-xs text-danger">{error}</p>}
      {confirm && <p className="m-0 text-sm">捨棄會刪除會議和本機錄音，無法復原。</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary flex-1" disabled={busy} onClick={() => setConfirm(!confirm)}>
          {confirm ? '取消' : '捨棄'}
        </button>
        <button type="button" className={`btn flex-1 ${confirm ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={confirm ? discard : upload}>
          {confirm ? '確認捨棄' : '上傳'}
        </button>
      </div>
      <p className="m-0 text-xs text-muted">按旁邊空白處可稍後再處理。</p>
    </Sheet>
  )
}
