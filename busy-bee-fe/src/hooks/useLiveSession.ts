import { useEffect, useState, useSyncExternalStore } from 'react'

import { defaultSessionDeps } from '../live/defaults'
import { LiveSession } from '../live/session'

/** 即時會議 session（F-LIVE）：一個頁面一個 session，卸載時停止一切（本機錄音備份保留供救回）。 */
export function useLiveSession() {
  const [session] = useState(() => new LiveSession(defaultSessionDeps()))
  const state = useSyncExternalStore(session.subscribe, session.getState)
  useEffect(() => () => session.dispose(), [session])

  // 會議進行中離開頁面 → 原生「資料未儲存」警告
  const active = state.phase === 'starting' || state.phase === 'live' || state.phase === 'finishing' ||
    state.phase === 'uploading' || (state.phase === 'error' && !state.temporary && state.backupFailed)
  useEffect(() => {
    if (!active) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])

  useEffect(() => {
    if (state.phase !== 'starting' && state.phase !== 'live') return
    const flush = () => session.flushAudio()
    const restore = () => session.resumeAudio()
    const visibility = () => document.hidden ? flush() : restore()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', flush)
    window.addEventListener('pageshow', restore)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('pageshow', restore)
    }
  }, [session, state.phase])

  // 手機切回前景後重新取得 Wake Lock。瀏覽器會在分頁隱藏時自動釋放。
  useEffect(() => {
    if (state.phase !== 'live' || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    let pending = false
    const acquire = async () => {
      if (document.hidden || pending || (lock && !lock.released)) return
      pending = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (cancelled) await next.release()
        else lock = next
      } catch {
        // 瀏覽器省電模式可能拒絕，仍可繼續會議。
      } finally {
        pending = false
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release().catch(() => {})
    }
  }, [state.phase])

  return { session, state }
}
