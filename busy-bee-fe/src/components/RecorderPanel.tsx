import { Mic, Pause, Play, Trash2 } from 'lucide-react'

import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { useAuth } from '../hooks/useAuth'
import type { RecordingBackup } from '../recording/backup'
import { auth } from '../services/firebase'
import { downloadFile } from '../services/shareFile'
import { RecordingRecovery } from './RecordingRecovery'
import { RecordingProjectSelect } from './RecordingProjectSelect'
import { useRecorder } from '../hooks/useRecorder'
import { useFileUpload } from '../hooks/useFileUpload'
import { scenarioLabels, type Language, type Meeting, type Scenario } from '../services/api/client'
import { formatClock } from '../utils/format'
import { scenarioThemes } from './scenarioTheme'

interface PanelProps {
  onUploaded?: (m: Meeting) => void
  highlight?: boolean
  scenario?: Scenario
  language?: Language
}

interface PendingRecording {
  file: File
  backup: RecordingBackup | null
}

export function RecorderPanel(props: PanelProps) {
  const { user } = useAuth()
  const ownerId = auth.currentUser?.uid
  if (!ownerId || !user) return null
  // 帳號變更時連同記憶體中的音訊和重試按鈕一起卸載。
  return <RecorderSession key={ownerId} {...props} ownerId={ownerId} />
}

function RecorderSession({
  ownerId,
  onUploaded,
  highlight = false,
  scenario = 'meeting',
  language = 'zh-TW',
}: PanelProps & { ownerId: string }) {
  const [projectId, setProjectId] = useState<string>()
  const rec = useRecorder({ ownerId, scenario, language, projectId })
  const [pending, setPending] = useState<PendingRecording | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const finish = async () => {
    const result = await rec.finish()
    if (!result) return
    if (mounted.current && auth.currentUser?.uid === ownerId) setPending(result)
    else await result.backup?.release()
  }

  if (pending) {
    return (
      <RecordingUpload
        ownerId={ownerId}
        file={pending.file}
        backup={pending.backup}
        projectId={pending.backup ? pending.backup.draft.projectId : projectId}
        scenario={pending.backup?.draft.scenario ?? scenario}
        language={pending.backup?.draft.language ?? language}
        onUploaded={(meeting) => {
          setPending(null)
          onUploaded?.(meeting)
        }}
      />
    )
  }

  const recovery = !rec.starting && (
    <RecordingRecovery ownerId={ownerId} onRecover={(file, backup) => setPending({ file, backup })} />
  )
  if (rec.phase === 'unsupported') {
    return <div>{recovery}<p className="text-center text-sm text-muted">此瀏覽器不支援錄音，請改用下方檔案上傳。</p></div>
  }

  const theme = scenarioThemes[scenario]

  if (!rec.isActive) {
    return (
      <div className="flex w-full flex-col items-center gap-6">
        <RecordingProjectSelect value={projectId} onChange={setProjectId} disabled={rec.starting} />
        <button
          type="button"
          disabled={rec.starting}
          aria-label="開始錄音"
          onClick={() => void rec.start()}
          className="group relative flex size-40 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        >
          {/* 向外擴散的聲波環（兩層錯開，像聲納）；顏色隨情境。只留聲納＋呼吸，避免多種動態同時搶戲 */}
          <span className={`animate-sonar absolute size-28 rounded-full border ${theme.ring}`} />
          <span className={`animate-sonar absolute size-28 rounded-full border ${theme.ring} [animation-delay:1.4s]`} />

          {/* 柔和光暈（呼吸脹縮） */}
          <span className={`animate-breathe absolute size-32 rounded-full blur-2xl ${theme.glow}`} />

          {/* 主鈕（呼吸放大縮小）；漸層/陰影/高亮環皆隨情境 */}
          <span
            className={`animate-breathe relative flex size-24 items-center justify-center rounded-full bg-gradient-to-b text-zinc-900 shadow-[0_0_70px_-8px] transition-shadow duration-300 group-hover:shadow-[0_0_100px_-4px] ${theme.button} ${theme.buttonHover}${
              highlight ? ` ring-4 ${theme.highlightRing} ring-offset-2 ring-offset-bg` : ''
            }`}
          >
            <Mic className="size-9" strokeWidth={1.75} />
          </span>
        </button>
        <p className="m-0 text-sm text-muted">{rec.starting ? '正在取得麥克風權限…' : '輕觸開始錄音'}</p>
        {recovery}
        {rec.error && <p className="m-0 text-sm text-danger">{rec.error}</p>}
      </div>
    )
  }

  const interrupted = rec.phase === 'interrupted'

  return (
    <div className="animate-scale-in flex flex-col items-center gap-5 pt-8 pb-2">
      <div className="flex items-center gap-3">
        <span className="relative flex size-3">
          {rec.phase === 'recording' && (
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
          )}
          <span
            className={`relative inline-flex size-3 rounded-full ${
              interrupted ? 'bg-amber-500' : rec.phase === 'paused' ? 'bg-muted' : 'bg-red-500'
            }`}
          />
        </span>
        <span className="font-mono text-5xl font-medium tabular-nums">{formatClock(rec.elapsedSec)}</span>
      </div>
      {rec.backupWarning && (
        <p role="alert" className="m-0 max-w-xs text-center text-sm text-warning">{rec.backupWarning}</p>
      )}
      {interrupted && (
        <p role="alert" className="m-0 max-w-xs text-center text-sm text-warning">
          錄音已中斷，可直接結束並上傳已錄部分。
        </p>
      )}
      {!interrupted && rec.warning && (
        <p role="alert" className="m-0 max-w-xs text-center text-sm text-warning">
          {rec.warning}
        </p>
      )}
      <div className="flex items-center gap-3">
        {!interrupted &&
          (rec.phase === 'recording' ? (
            <button type="button" className="btn btn-secondary" onClick={rec.pause}>
              <Pause className="size-4" />
              暫停
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={rec.resume}>
              <Play className="size-4" />
              繼續
            </button>
          ))}
        <button type="button" className="btn btn-primary" onClick={() => void finish()}>
          結束並上傳
        </button>
        <button
          type="button"
          aria-label="捨棄錄音"
          className="btn btn-ghost size-11 px-0 text-danger hover:text-danger"
          onClick={() => {
            if (window.confirm('確定捨棄這段錄音嗎？本機備份也會永久刪除。')) rec.discard()
          }}
        >
          <Trash2 className="size-5" />
        </button>
      </div>
    </div>
  )
}

/** 正常結束和救回共用同一上傳流程。只有 complete-upload 成功才刪除本機備份。 */
function RecordingUpload({
  ownerId, scenario, language, onUploaded, file, backup, projectId,
}: PanelProps & PendingRecording & { ownerId: string, projectId?: string }) {
  const mounted = useRef(false)
  const sending = useRef(false)
  const completed = useRef<Meeting | null>(null)
  const [cleanupFailure, setCleanupFailure] = useState(false)
  const [retryProject, setRetryProject] = useState(projectId)
  const { state: upload, upload: uploadFile } = useFileUpload({
    scenario,
    language,
    projectId: retryProject,
    onUploaded: (meeting) => { completed.current = meeting },
    titleFor: (audio) => `${scenarioLabels[scenario ?? 'meeting']}${audio.name.replace(/\.[^.]+$/, '')}`,
  })

  const send = async () => {
    if (sending.current || completed.current || auth.currentUser?.uid !== ownerId) return
    sending.current = true
    await uploadFile(file)
    if (completed.current) {
      try {
        await backup?.remove()
        if (mounted.current && auth.currentUser?.uid === ownerId) onUploaded?.(completed.current)
      } catch {
        setCleanupFailure(true)
      }
    } else if (!mounted.current) {
      await backup?.release()
    }
    sending.current = false
  }

  const initialSend = useEffectEvent(() => { void send() })
  useEffect(() => {
    mounted.current = true
    initialSend()
    return () => {
      mounted.current = false
      if (!sending.current) void backup?.release()
    }
  }, [backup])

  if (cleanupFailure) {
    return (
      <div className="text-center">
        <p role="alert">已上傳，但本機備份未刪除。請捨棄該備份，避免重複上傳。</p>
        <button type="button" className="btn btn-primary" onClick={() => onUploaded?.(completed.current!)}>完成</button>
      </div>
    )
  }

  if (upload.phase === 'error') {
    return (
      <div className="flex w-full flex-col items-center gap-3 py-8">
        <p role="alert" className="m-0 text-sm text-danger">{upload.message}</p>
        <RecordingProjectSelect value={retryProject} onChange={setRetryProject} />
        <button type="button" className="btn btn-primary" onClick={() => void send()}>重試上傳</button>
        <button type="button" className="btn btn-secondary" onClick={() => downloadFile(file)}>下載錄音</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center gap-3 py-8">
      <p className="m-0 text-sm text-muted">錄音上傳中…</p>
      <progress className="progress w-56" value={upload.phase === 'uploading' ? upload.percent : 100} max={100} />
    </div>
  )
}
