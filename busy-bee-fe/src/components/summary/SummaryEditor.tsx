import { useEffect, useRef, useState } from 'react'
import { ChevronDown, PencilLine } from 'lucide-react'

import { useApiCall } from '../../hooks/useApiCall'
import {
  ApiError, draftSummary, saveSummary, summaryHistory,
  type MeetingDetail, type SummaryDocument, type SummaryPrompt, type SummaryVersion,
} from '../../services/api/client'
import { formatDateTime } from '../../utils/format'
import { SummaryFields } from './SummaryFields'
import { SummaryGenerate } from './SummaryGenerate'
import { SummaryPreview } from './SummaryPreview'

interface Props {
  meeting: MeetingDetail
  visible: boolean
  correctionRunning: boolean
  onSaved: (meeting: MeetingDetail) => void
  onReload: () => void
}

// 草稿永遠帶著開始編輯時的版本，背景更新不能把它改成新版的寫入憑證。
interface Draft {
  revision: string
  document: SummaryDocument
  restoring?: boolean
}

const modes = { edit: '手動編輯', ai: 'AI 重寫', history: '版本紀錄' }
type Mode = keyof typeof modes
type Task = 'history' | 'generate' | 'save'
const messages = { history: '正在載入版本…', generate: '正在產生草稿…', save: '正在儲存摘要…' }

/** 切換會議清掉編輯狀態；同場會議切換分頁或重新載入時保留草稿。 */
export function SummaryEditor(props: Props) {
  return <Editor key={props.meeting.id} {...props} />
}

function Editor({ meeting, visible, correctionRunning, onSaved, onReload }: Props) {
  const call = useApiCall()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('edit')
  const [draft, setDraft] = useState<Draft>()
  const [preview, setPreview] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [history, setHistory] = useState<{ revision: string; versions: SummaryVersion[] }>()
  const [task, setTask] = useState<Task>()
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState<MeetingDetail>()
  const active = useRef(false)
  const latestRevision = useRef(meeting.summaryRevision)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  useEffect(() => {
    latestRevision.current = meeting.summaryRevision
  }, [meeting.summaryRevision])

  const revision = meeting.summaryRevision
  if (!revision && !draft) return null
  const current: SummaryDocument = {
    summary: meeting.summary ?? '',
    sections: meeting.summarySections,
    pins: meeting.summaryPins ?? [],
  }
  // 要等父層真的載入資料才解除 409。草稿與新版不同仍禁止儲存。
  const stale = conflict === meeting || Boolean(draft && draft.revision !== revision)
  const blocked = Boolean(task || stale || correctionRunning || !revision)
  const hasTranscript = Boolean(meeting.transcript?.trim() || meeting.transcriptSegments?.some((s) => s.text.trim()))

  const run = async (kind: Task, action: () => Promise<void>) => {
    if (task || (kind !== 'history' && blocked)) return
    setTask(kind)
    setError('')
    try {
      await action()
    } catch (e) {
      if (!active.current) return
      if (e instanceof ApiError && e.status === 409) setConflict(meeting)
      else if (e instanceof ApiError && e.status === 429) setError('操作次數已達限制，請稍後再試。')
      else if (kind === 'history') setError('無法載入版本，請重試。')
      else if (kind === 'generate') setError('產生失敗，請檢查逐字稿與重寫指令後再試。')
      else setError('儲存失敗，草稿仍在。請檢查內容與連線後重試。')
    } finally {
      if (active.current) setTask(undefined)
    }
  }

  const loadHistory = () => {
    if (!revision || draft) return
    void run('history', async () => {
      const versions = await call(summaryHistory, meeting.id)
      if (active.current) setHistory({ revision, versions: versions ?? [] })
    })
  }
  const generate = (input: Omit<SummaryPrompt, 'revision'>) => {
    if (!revision || draft || !hasTranscript) return
    void run('generate', async () => {
      const document = await call(draftSummary, meeting.id, { ...input, revision })
      if (!active.current) return
      setDraft({ document, revision })
      setPreview(true)
    })
  }
  const discard = () => {
    setDraft(undefined)
    setPreview(false)
    setError('')
  }
  const save = () => {
    if (!draft || !preview) return
    void run('save', async () => {
      const updated = await call(saveSummary, meeting.id, { revision: draft.revision, document: draft.document })
      if (!active.current) return
      // 寫入成功後若另一個更新先到了，不能用較晚回來的舊回應蓋掉它。
      if (latestRevision.current !== draft.revision && latestRevision.current !== updated.summaryRevision) return
      discard()
      setConflict(undefined)
      setHistory(undefined)
      setMode('edit')
      setInstruction('')
      setOpen(false)
      onSaved(updated)
    })
  }

  return (
    <section hidden={!visible} className="min-w-0 rounded-xl border border-border bg-surface text-sm wrap-anywhere">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 px-3 py-2 font-medium">
        <PencilLine className="size-4" />編輯摘要
        {draft && <span className="text-xs text-warning">尚未儲存</span>}
        <ChevronDown className={`ml-auto size-4 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border p-3">
          {!draft && (
            <div className="grid grid-cols-3 rounded-lg bg-bg p-1">
              {(Object.keys(modes) as Mode[]).map((value) => (
                <button key={value} type="button" aria-pressed={mode === value} disabled={Boolean(task)}
                  className={`min-h-11 rounded-md text-xs font-medium ${mode === value ? 'bg-surface shadow-sm' : 'text-muted'}`}
                  onClick={() => {
                    setMode(value)
                    setError('')
                    if (value === 'history') loadHistory()
                  }}>
                  {modes[value]}
                </button>
              ))}
            </div>
          )}
          {correctionRunning && (
            <p className="text-xs text-warning">正在校正逐字稿，完成前暫停編輯、重寫與還原。</p>
          )}
          {stale && (
            <div role="alert" className="space-y-2 text-warning">
              <p>會議已更新或正在校正，請重新載入。{draft && '草稿會保留，請先對照新版，再放棄草稿重新編輯。'}</p>
              <button type="button" className="btn btn-secondary" disabled={Boolean(task)} onClick={() => onReload()}>
                重新載入會議
              </button>
            </div>
          )}
          {draft && preview ? (
            <SummaryPreview current={current} next={draft.document} names={meeting.speakerNames} restoring={!!draft.restoring} />
          ) : mode === 'edit' ? (
            <>
              <p className="text-xs leading-5 text-muted">
                手動修改會勾選保留，可自行取消。離開會議前請儲存草稿。
              </p>
              <fieldset className="min-w-0" disabled={blocked}>
                <SummaryFields doc={draft?.document ?? current} onChange={(document) => {
                  if (revision && !blocked) setDraft({ revision, document })
                }} />
              </fieldset>
            </>
          ) : mode === 'ai' ? (
            <>
              {!hasTranscript && <p className="text-xs text-warning">沒有可用的逐字稿，無法使用 AI 重寫。</p>}
              {hasTranscript && meeting.audioDeleted && <p className="text-xs text-muted">音檔已刪除，仍可依逐字稿重寫。</p>}
              <SummaryGenerate key={revision} doc={current} instruction={instruction} onInstruction={setInstruction}
                disabled={blocked || !hasTranscript} onGenerate={generate} />
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted">最多保留最近 20 個舊版本，選擇後可預覽與還原。</p>
              {history && history.revision === revision ? (
                <div className="max-h-72 divide-y divide-border overflow-y-auto">
                  {!history.versions.length && <p>尚無舊版本</p>}
                  {history.versions.map(({ archivedAt, document }, i) => (
                    <button key={i} type="button" className="block min-h-11 w-full py-2 text-left" disabled={Boolean(task)}
                      onClick={() => {
                        setDraft({ revision: history.revision, document, restoring: true })
                        setPreview(true)
                      }}>
                      <span className="block text-xs text-muted">{formatDateTime(archivedAt)} · 第 {i + 1} 筆</span>
                      <span className="block truncate">{document.summary || '查看舊版摘要'}</span>
                    </button>
                  ))}
                </div>
              ) : !task && <button type="button" className="btn btn-secondary" onClick={loadHistory}>重新載入版本</button>}
            </div>
          )}
          {task && <p role="status" className="text-xs text-muted">{messages[task]}</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
          {draft && (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-ghost px-2" type="button" onClick={discard} disabled={Boolean(task)}>
                {draft.restoring ? '返回版本紀錄' : '放棄草稿'}
              </button>
              {preview && !draft.restoring && (
                <button type="button" className="btn btn-secondary px-2" disabled={Boolean(task)}
                  onClick={() => { setMode('edit'); setPreview(false); setError('') }}>繼續編輯</button>
              )}
              {preview ? (
                <button className="btn btn-primary flex-1 px-2" type="button" disabled={blocked} onClick={save}>
                  {draft.restoring ? '確認還原' : '確認儲存'}
                </button>
              ) : (
                <button className="btn btn-primary flex-1 px-2" type="button" onClick={() => setPreview(true)}>
                  預覽變更
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
