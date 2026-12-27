import { useCallback, useEffect, useRef, useState } from 'react'

import { AudioParts } from '../recording/audioParts'
import { recordingFile, startBackup, type RecordingSettings } from '../recording/backup'
import { flushRecorder, stopRecorder } from '../recording/mediaRecorder'
import { setRecordingActive } from './recordingGuard'

export type RecorderPhase = 'idle' | 'recording' | 'paused' | 'interrupted' | 'unsupported'

interface RecorderState {
  phase: RecorderPhase
  /** 已錄製秒數（暫停時不累計） */
  elapsedSec: number
  error: string | null
  /** 錄音中偵測到收不到麥克風聲音（被通話或其他 App 占用）；恢復收到資料後自動清除。 */
  warning: string | null
  backupWarning?: string
}

/** 依瀏覽器支援度挑選錄音格式：Chrome/Firefox → webm/opus；Safari → mp4(aac) */
function pickMimeType(): string | null {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return null
}

/** 人聲錄音位元率：32 kbps 足以辨識，檔案約為瀏覽器預設的 1/3～1/4（省上傳與 GCS 費用）。 */
const AUDIO_BITS_PER_SECOND = 32_000

/** 小於此大小的錄音視為沒錄到聲音，不上傳（空 webm 只有幾 bytes；32 kbps 一秒約 4 KB）。 */
export const MIN_AUDIO_BYTES = 1024

/** 錄音中超過此時間沒收到任何聲音資料就警告（recorder 每秒送一塊，留足 iOS 延遲的餘裕）。 */
export const NO_AUDIO_STALL_MS = 10_000

const NO_AUDIO_WARNING =
  '沒有收到麥克風的聲音，可能被通話或其他 App 占用。請結束通話或關閉占用麥克風的 App。若仍未恢復，可先結束並上傳已錄部分。'
const EMPTY_RECORDING_ERROR =
  '這次沒有錄到聲音，所以沒有上傳。請確認麥克風沒有被通話或其他 App 占用後重新錄音。'

const BACKUP_WARNING =
  '無法在此裝置持續備份。請留在本頁直到上傳成功。'

/**
 * 瀏覽器錄音。stop() 回傳可直接走上傳流程的 File；
 * 錄音中頁面關閉/重整會跳出瀏覽器原生警告（beforeunload）。
 *
 * iOS 休眠/進背景會凍結頁面並切斷麥克風串流，MediaRecorder 被系統停成 inactive：
 * - 錄音中持有 Screen Wake Lock，避免螢幕因閒置自動休眠（主要對症）。
 * - 被系統中斷時進入 'interrupted'（停掉假象計時器），仍能結束並上傳已錄片段。
 * - stop() 對已 inactive 的 recorder 也能收尾，不再卡死、不整段丟失。
 *
 * 麥克風被通話或其他 App 占用時，iOS 不會停掉 recorder（計時器照跑），只是不再產生聲音資料：
 * - 音軌被靜音（mute）或超過 NO_AUDIO_STALL_MS 沒收到資料 → 設定 warning 提醒使用者。
 * - 結束時音檔小於 MIN_AUDIO_BYTES → 不回傳檔案，改設 error，避免上傳空檔。
 */
export function useRecorder(settings?: RecordingSettings) {
  const [state, setState] = useState<RecorderState>({
    phase: typeof MediaRecorder === 'undefined' ? 'unsupported' : 'idle',
    elapsedSec: 0,
    error: null,
    warning: null,
  })
  const mountedRef = useRef(false)
  const startingRef = useRef(false)
  const [starting, setStarting] = useState(false)
  const backupRef = useRef<ReturnType<typeof startBackup> | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef(new AudioParts())
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)
  // 區分「使用者主動結束/捨棄」與「系統中斷」：後者才標記為 interrupted。
  const userStoppingRef = useRef(false)
  // 最後一次收到聲音資料的時間；暫停後繼續會重設，暫停期間不算異常。
  const lastDataAtRef = useRef(0)

  const isActive =
    state.phase === 'recording' || state.phase === 'paused' || state.phase === 'interrupted'

  // 錄音中離開頁面 → 原生「資料未儲存」警告
  useEffect(() => {
    if (!isActive) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isActive])

  const startTimer = useCallback(() => {
    lastDataAtRef.current = Date.now()
    timerRef.current = setInterval(() => {
      const stalled = Date.now() - lastDataAtRef.current > NO_AUDIO_STALL_MS
      setState((s) => ({
        ...s,
        elapsedSec: s.elapsedSec + 1,
        warning: stalled ? NO_AUDIO_WARNING : s.warning,
      }))
    }, 1000)
  }, [])

  const stopTimer = useCallback(() => clearInterval(timerRef.current), [])

  // Screen Wake Lock：防止螢幕因閒置自動休眠（iOS 16.4+ / Chrome 支援；不支援時靜默略過）。
  const acquireWakeLock = useCallback(async () => {
    const recorder = recorderRef.current
    if (!('wakeLock' in navigator) || recorder?.state !== 'recording' || document.hidden) return
    if (wakeLockRef.current && !wakeLockRef.current.released) return
    try {
      const lock = await navigator.wakeLock.request('screen')
      if (recorderRef.current === recorder && recorder.state === 'recording' && !userStoppingRef.current &&
        (!wakeLockRef.current || wakeLockRef.current.released)) wakeLockRef.current = lock
      else await lock.release()
    } catch {
      // 取不到（權限/背景）不影響錄音，忽略
    }
  }, [])

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release().catch(() => {
      /* 已釋放或頁面關閉，忽略 */
    })
    wakeLockRef.current = null
  }, [])

  // 錄音中標記全域旗標：分頁列據此攔截切換（切頁會卸載錄音頁、遺失錄音）
  useEffect(() => {
    setRecordingActive(isActive)
  }, [isActive])

  // 卸載時收尾：停止錄音、釋放麥克風與 Wake Lock、清計時器。
  // 正常路徑已被分頁攔截擋下；此處是安全網（如推播深連結導頁），避免 iOS 麥克風指示燈一直亮著。
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const recorder = recorderRef.current
      if (recorder && !userStoppingRef.current) {
        userStoppingRef.current = true
        const backup = backupRef.current
        // stop() 會先送最後一個 dataavailable，等 onstop 才釋放備份鎖。
        void stopRecorder(recorder).then(() => {
          recorder.ondataavailable = null
          return backup?.release()
        })
        recorderRef.current = null
      }
      recorder?.stream.getTracks().forEach((t) => t.stop())
      clearInterval(timerRef.current)
      releaseWakeLock()
      setRecordingActive(false)
    }
  }, [releaseWakeLock])

  const interrupt = useCallback((recorder: MediaRecorder) => {
    if (userStoppingRef.current || recorder !== recorderRef.current) return
    stopTimer()
    releaseWakeLock()
    recorder.stream.getTracks().forEach((t) => t.stop())
    setState((s) => ({ ...s, phase: 'interrupted' }))
  }, [stopTimer, releaseWakeLock])

  // 背景凍結時可能漏掉 stop / ended，回前景重新確認實際狀態。
  useEffect(() => {
    if (!isActive) return
    const flush = () => flushRecorder(recorderRef.current)
    const onVisibility = () => {
      const recorder = recorderRef.current
      if (!recorder || userStoppingRef.current) return
      if (document.hidden) return flush()
      const track = recorder.stream.getAudioTracks()[0]
      if (recorder.state === 'inactive' || track?.readyState === 'ended') {
        interrupt(recorder)
      } else if (state.phase === 'recording') {
        if (track?.muted) setState((s) => ({ ...s, warning: NO_AUDIO_WARNING }))
        void acquireWakeLock()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flush)
    window.addEventListener('pageshow', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('pageshow', onVisibility)
    }
  }, [isActive, state.phase, acquireWakeLock, interrupt])

  // 從已收到的 chunks 組出檔案並清理狀態（無論 recorder 是使用者停或被系統停都適用）。
  const finalize = useCallback(
    (recorder: MediaRecorder) => {
      recorder.stream.getTracks().forEach((t) => t.stop())
      recorder.ondataavailable = null
      const backup = backupRef.current
      const file = recordingFile(chunksRef.current.parts(), recorder.mimeType, backup?.draft.startedAt ?? Date.now())
      backupRef.current = null
      chunksRef.current = new AudioParts()
      recorderRef.current = null
      stopTimer()
      releaseWakeLock()
      if (file.size < MIN_AUDIO_BYTES) {
        void backup?.remove().catch(() => {})
        setState({ phase: 'idle', elapsedSec: 0, error: EMPTY_RECORDING_ERROR, warning: null })
        return null
      }
      setState({ phase: 'idle', elapsedSec: 0, error: null, warning: null })
      return { file, backup }
    },
    [stopTimer, releaseWakeLock],
  )

  const start = useCallback(async () => {
    if (startingRef.current || recorderRef.current) return
    const mimeType = typeof MediaRecorder === 'undefined' ? null : pickMimeType()
    if (!mimeType) {
      setState((s) => ({ ...s, phase: 'unsupported', error: '此瀏覽器不支援錄音，請改用檔案上傳。' }))
      return
    }
    startingRef.current = true
    setStarting(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
      const chunks = new AudioParts()
      chunksRef.current = chunks
      let backup: ReturnType<typeof startBackup> | null = null
      userStoppingRef.current = false
      recorder.ondataavailable = (e) => {
        if (e.data.size === 0) return
        backup?.append(e.data)
        if (recorder !== recorderRef.current) return
        chunks.append(e.data)
        lastDataAtRef.current = Date.now()
        if (!track?.muted) setState((s) => (s.warning ? { ...s, warning: null } : s))
      }
      // iOS 通話等占用麥克風時會把音軌靜音而不是停掉 recorder → 立即提醒
      const track = stream.getAudioTracks()[0]
      if (track) track.onmute = () => {
        if (recorder === recorderRef.current) setState((s) => ({ ...s, warning: NO_AUDIO_WARNING }))
      }
      // 系統中斷（休眠/來電/背景）會停掉 recorder；非使用者主動 → 標記 interrupted，
      // 停掉會誤導的計時器，已錄片段留在 chunksRef 等使用者結束上傳。
      const onUnexpectedStop = () => interrupt(recorder)
      if (track) track.onended = onUnexpectedStop
      recorder.onstop = onUnexpectedStop
      recorder.onerror = onUnexpectedStop
      recorder.start(1000) // 每秒收一塊，避免長錄音單一大 chunk
      recorderRef.current = recorder
      setState({ phase: 'recording', elapsedSec: 0, error: null, warning: null })
      if (settings) {
        const warn = () => {
          if (recorder === recorderRef.current) setState((s) => ({ ...s, backupWarning: BACKUP_WARNING }))
        }
        try {
          backup = startBackup(settings, recorder.mimeType || mimeType, warn)
          backupRef.current = backup
        } catch {
          warn()
        }
      }
      startTimer()
      void acquireWakeLock()
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      const denied = e instanceof DOMException && e.name === 'NotAllowedError'
      setState((s) => ({
        ...s,
        error: denied
          ? '無法取得麥克風權限，請在瀏覽器網址列允許麥克風後重試。'
          : '啟動錄音失敗，請確認麥克風可用。',
      }))
    } finally {
      startingRef.current = false
      if (mountedRef.current) setStarting(false)
    }
  }, [settings, startTimer, interrupt, acquireWakeLock])

  const pause = useCallback(() => {
    if (recorderRef.current?.state !== 'recording') return
    recorderRef.current.pause()
    stopTimer()
    releaseWakeLock()
    setState((s) => ({ ...s, phase: 'paused' }))
  }, [stopTimer, releaseWakeLock])

  const resume = useCallback(() => {
    if (recorderRef.current?.state !== 'paused') return
    recorderRef.current.resume()
    startTimer()
    void acquireWakeLock()
    setState((s) => ({ ...s, phase: 'recording' }))
  }, [startTimer, acquireWakeLock])

  /** 結束錄音，將備份鎖交給上傳流程；系統中斷也能收尾。 */
  const finish = useCallback(async () => {
    const recorder = recorderRef.current
    if (!recorder || userStoppingRef.current) return null
    userStoppingRef.current = true
    stopTimer()
    await stopRecorder(recorder)
    return finalize(recorder)
  }, [finalize, stopTimer])

  /** 維持只需 File 的用法，讓沒有接手上傳的備份可在本機救回。 */
  const stop = useCallback(async () => {
    const result = await finish()
    void result?.backup?.release()
    return result?.file ?? null
  }, [finish])

  const discard = useCallback(() => {
    const recorder = recorderRef.current
    if (!recorder || userStoppingRef.current) return
    userStoppingRef.current = true
    recorder.ondataavailable = null
    const backup = backupRef.current
    backupRef.current = null
    recorder.onstop = null
    try {
      if (recorder.state !== 'inactive') recorder.stop()
    } catch {
      /* 系統已中斷，直接釋放麥克風 */
    }
    recorder.stream.getTracks().forEach((t) => t.stop())
    chunksRef.current = new AudioParts()
    recorderRef.current = null
    stopTimer()
    releaseWakeLock()
    setState({ phase: 'idle', elapsedSec: 0, error: null, warning: null })
    void backup?.remove().catch(() => {
      if (!recorderRef.current) setState((s) => ({ ...s, error: '本機備份未刪除，請稍後再試。' }))
    })
  }, [stopTimer, releaseWakeLock])

  return { ...state, isActive, starting, start, pause, resume, stop, finish, discard }
}
