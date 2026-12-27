import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FastForward, Pause, Play, Rewind } from 'lucide-react'

import { getMeetingAudioURL } from '../services/api/client'
import { useApiCall } from '../hooks/useApiCall'
import { formatClock } from '../utils/format'

/** 網址取得多久後出錯才視為過期而重抓（後端簽名 TTL 15 分鐘；剛取得就出錯代表別的問題，不重抓避免無限重試）。 */
const URL_STALE_MS = 60 * 1000

/** 音檔播放器：播放/暫停、±10 秒、可拖曳進度條。時長以後端 durationSeconds 為準
 *  （MediaRecorder 產生的 webm 常無 duration metadata）。
 *  簽名網址會過期：播放出錯且網址已取得一段時間 → 重新取得網址，並從原位置續播。 */
export function AudioPlayer({
  meetingId,
  durationSeconds,
  audioRef,
}: {
  meetingId: string
  durationSeconds: number
  audioRef: RefObject<HTMLAudioElement | null>
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const call = useApiCall()
  const fetchedAtRef = useRef(0)
  // 使用者想播放中（play 事件後、pause 前）；重抓網址後據此決定是否續播
  const wantPlayRef = useRef(false)
  const resumeRef = useRef<{ time: number; play: boolean } | null>(null)
  const activeRef = useRef(true)

  const fetchURL = useCallback(async () => {
    try {
      const { url } = await call(getMeetingAudioURL, meetingId)
      if (!activeRef.current) return
      fetchedAtRef.current = Date.now()
      setUrl(url)
    } catch {
      if (activeRef.current) setFailed(true)
    }
  }, [meetingId, call])

  useEffect(() => {
    activeRef.current = true
    void fetchURL()
    return () => {
      activeRef.current = false
    }
  }, [fetchURL])

  const onError = () => {
    if (Date.now() - fetchedAtRef.current < URL_STALE_MS) return
    const a = audioRef.current
    resumeRef.current = { time: a?.currentTime ?? 0, play: wantPlayRef.current }
    fetchedAtRef.current = Date.now() // 重抓期間再出錯不重複觸發
    void fetchURL()
  }

  const onLoadedMetadata = () => {
    const a = audioRef.current
    const resume = resumeRef.current
    if (!a || !resume) return
    resumeRef.current = null
    a.currentTime = resume.time
    if (resume.play) void a.play().catch(() => {})
  }

  if (failed) return null

  const total = durationSeconds > 0 ? durationSeconds : 0
  const toggle = () => {
    const a = audioRef.current
    if (!a) return
    if (a.paused) void a.play()
    else a.pause()
  }
  const skip = (delta: number) => {
    const a = audioRef.current
    if (a) a.currentTime = Math.max(0, a.currentTime + delta)
  }
  const seek = (v: number) => {
    const a = audioRef.current
    if (a) a.currentTime = v
    setCur(v)
  }

  // 貼底常駐 mini-player：透過 Portal 掛到 body，避免 AppShell 帶 transform 的 <main>
  // 成為 fixed containing block（與 Sheet 同源問題）。閱讀長逐字稿時隨時可播/seek。
  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-1.5 px-3">
        <audio
          ref={audioRef}
          src={url ?? undefined}
          preload="metadata"
          onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
          onLoadedMetadata={onLoadedMetadata}
          onError={onError}
          onPlay={() => {
            wantPlayRef.current = true
            setPlaying(true)
          }}
          onPause={() => {
            wantPlayRef.current = false
            setPlaying(false)
          }}
          onEnded={() => {
            wantPlayRef.current = false
            setPlaying(false)
          }}
        />
        <button
          type="button"
          className="btn btn-ghost size-9 shrink-0 px-0 text-muted"
          aria-label="倒退 10 秒"
          onClick={() => skip(-10)}
          disabled={!url}
        >
          <Rewind className="size-4" />
        </button>
        <button
          type="button"
          className="btn btn-primary size-10 shrink-0 rounded-full px-0"
          aria-label={playing ? '暫停' : '播放'}
          onClick={toggle}
          disabled={!url}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <button
          type="button"
          className="btn btn-ghost size-9 shrink-0 px-0 text-muted"
          aria-label="快轉 10 秒"
          onClick={() => skip(10)}
          disabled={!url}
        >
          <FastForward className="size-4" />
        </button>
        <span className="w-9 shrink-0 text-right font-mono text-micro tabular-nums text-muted">{formatClock(cur)}</span>
        <input
          type="range"
          className="min-w-0 flex-1 accent-accent"
          min={0}
          max={total || 0}
          step={0.1}
          value={Math.min(cur, total || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!url}
          aria-label="播放進度"
        />
        <span className="w-9 shrink-0 font-mono text-micro tabular-nums text-muted">{formatClock(total)}</span>
      </div>
    </div>,
    document.body,
  )
}
