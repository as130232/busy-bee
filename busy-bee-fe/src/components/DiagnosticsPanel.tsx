import { useState, useSyncExternalStore } from 'react'

import {
  buildVersion, clearDiagnostics, diagnosticLimit, getDiagnostics, subscribeDiagnostics,
} from '../services/diagnostics'

export function DiagnosticsPanel() {
  const entries = useSyncExternalStore(subscribeDiagnostics, getDiagnostics)
  const [feedback, setFeedback] = useState('')
  const text = entries.map(({ time, version, source, kind }) =>
    [new Date(time).toISOString(), version, source, kind].join(' '),
  ).join('\n')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setFeedback('已複製診斷紀錄')
    } catch {
      setFeedback('無法使用剪貼簿，請展開紀錄並手動複製。')
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      <p>前端版本 <code>{buildVersion}</code></p>
      <p className="text-xs leading-5 text-muted">
        這個分頁最多保留最近 {diagnosticLimit} 筆錯誤的時間、版本與類型。沒有會議內容，也不會自動上傳。
      </p>
      {entries.length ? (
        <>
          <details>
            <summary className="cursor-pointer py-3">查看 {entries.length} 筆診斷紀錄</summary>
            <pre className="max-h-48 overflow-y-auto rounded-lg bg-bg p-3 text-xs whitespace-pre-wrap wrap-anywhere select-text">{text}</pre>
          </details>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary flex-1" onClick={() => void copy()}>複製紀錄</button>
            <button type="button" className="btn btn-ghost" onClick={() => {
              clearDiagnostics()
              setFeedback('已清除診斷紀錄')
            }}>清除紀錄</button>
          </div>
        </>
      ) : <p className="text-xs text-muted">目前沒有錯誤紀錄</p>}
      {feedback && <p role="status" className="text-xs text-muted">{feedback}</p>}
    </div>
  )
}
