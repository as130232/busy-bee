import { useState } from 'react'
import { Copy, Share2, Sparkles } from 'lucide-react'

import { assistMeeting } from '../../services/assist'

const documents = {
  PRD: '背景與問題、目標與非目標、使用者與場景、功能需求與優先序、可驗證的驗收條件、開放問題、決議與行動項（含負責人、期限）',
  'Tech Spec': '背景與現況、技術方案概述與取捨、架構與流程設計、資料模型與 API 影響、風險與緩解、待確認技術問題、建議實作步驟',
  ADR: '決策狀態、脈絡、選項與取捨、決策與理由、影響及後續行動',
  Daily: '依講者列出已完成、今天計畫、阻礙、需要協助的事',
  Sprint: '迭代目標、承諾範圍、交付進度、相依性、風險與追蹤事項',
  '1on1': '雙方近況、雙向回饋、成長目標、需要的支持、下次追蹤事項',
  需求: '使用者問題、使用情境、需求範圍、限制、優先序與驗收標準',
  事故檢討: '影響、時間軸、已確認原因、待驗證假設、復原措施、預防措施與負責人',
  學習: '學習目標、關鍵概念、例子、疑問與複習題，區分原文事實和建議練習',
}
const destinations = {
  Jira: '工單標題、使用者故事、範圍、驗收條件、相依性與待確認項目',
  GitHub: '以 Markdown 撰寫 Issue 標題、背景、重現或執行步驟、預期結果與驗收清單',
  Slack: '簡短頻道訊息，條列重點、決議、下一步與需要回覆的問題，不標註帳號',
  Notion: '以 Markdown 撰寫會議紀錄，包含摘要、主題、決議、負責人與待辦勾選清單',
}
const templates = { ...documents, ...destinations, 自訂模板: '', 本場提問: '' }
type Template = keyof typeof templates

// 只在使用者主動要求時送出。空 text 由後端依 owner 取得完整逐字稿。
export function DraftPanel({ meetingId }: { meetingId: string }) {
  const [template, setTemplate] = useState<Template>('PRD')
  const [custom, setCustom] = useState('')
  const [question, setQuestion] = useState('')
  const [drafts, setDrafts] = useState<Partial<Record<Template, string>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const asking = template === '本場提問'
  const draft = drafts[template]
  const instruction = asking ? question.trim() : template === '自訂模板' ? custom.trim()
    : `產生 ${template} 草稿，包含${templates[template]}。保留章節標題，缺少依據時標示「會議未討論」。`

  const generate = async () => {
    if (busy || !instruction) return
    setError('')
    setBusy(true)
    try {
      const result = await assistMeeting(meetingId, asking ? 'ask' : 'document', '', instruction)
      if (!result.trim()) throw new Error('沒有取得內容，請重新產生。')
      setDrafts((prev) => ({ ...prev, [template]: result }))
    } catch (e) {
      setError(e instanceof Error ? e.message : '產生失敗，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h2 className="m-0 text-sm font-semibold">AI 文件與提問</h2>
      <select
        className="input" aria-label="選擇模板或提問" value={template} disabled={busy}
        onChange={(e) => { setTemplate(e.target.value as Template); setError('') }}
      >
        <option>本場提問</option>
        <optgroup label="文件模板">
          {Object.keys(documents).map((key) => <option key={key}>{key}</option>)}
          <option>自訂模板</option>
        </optgroup>
        <optgroup label="分享草稿">
          {Object.keys(destinations).map((key) => <option key={key}>{key}</option>)}
        </optgroup>
      </select>
      {asking || template === '自訂模板' ? (
        <textarea
          aria-label={asking ? '本場問題' : '自訂模板內容'} disabled={busy}
          className="input h-24 py-2" maxLength={1000}
          placeholder={asking ? '這場會議還有哪些問題沒解決？' : '輸入章節、格式與整理需求（最多 1,000 字）'}
          value={asking ? question : custom}
          onChange={(e) => (asking ? setQuestion : setCustom)(e.target.value)}
        />
      ) : (
        <p className="m-0 text-xs leading-5 text-muted">{templates[template]}</p>
      )}
      <p className="m-0 text-xs leading-5 text-muted">
        AI 會依這場會議的逐字稿整理。草稿只保留到離開這一頁，請核對後再自行分享。
      </p>
      <button type="button" className="btn btn-primary w-full" disabled={!instruction || busy} onClick={() => void generate()}>
        <Sparkles className="size-4" />
        {busy ? '處理中…' : asking ? '送出問題' : draft ? '重新產生並覆蓋草稿' : '產生草稿'}
      </button>
      {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
      {draft !== undefined && !busy && (
        <DraftEditor
          key={template}
          draft={draft}
          onChange={(text) => setDrafts((prev) => ({ ...prev, [template]: text }))}
        />
      )}
    </section>
  )
}

function DraftEditor({ draft, onChange }: { draft: string, onChange: (text: string) => void }) {
  const [confirmed, setConfirmed] = useState(false)
  const [message, setMessage] = useState('')
  const ready = confirmed && !!draft.trim()
  const send = async (share: boolean) => {
    if (!ready) return
    setMessage('')
    try {
      if (share) await navigator.share({ text: draft })
      else {
        await navigator.clipboard.writeText(draft)
        setMessage('已複製草稿')
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return
      setMessage(share ? '無法開啟分享，請改用複製。' : '無法存取剪貼簿，請手動選取文字複製。')
    }
  }
  return (
    <div className="space-y-2">
      <textarea
        className="input h-72 py-2 leading-6"
        aria-label="編輯草稿"
        value={draft}
        onChange={(e) => {
          onChange(e.target.value)
          setConfirmed(false)
          setMessage('')
        }}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={confirmed} disabled={!draft.trim()} onChange={(e) => setConfirmed(e.target.checked)} />
        我已確認內容與分享範圍
      </label>
      <div className="flex gap-2">
        <button type="button" disabled={!ready} className="btn btn-secondary flex-1" onClick={() => void send(false)}>
          <Copy className="size-4" />複製草稿
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" disabled={!ready} className="btn btn-secondary flex-1" onClick={() => void send(true)}>
            <Share2 className="size-4" />分享草稿
          </button>
        )}
      </div>
      {message && <p role="status" className="m-0 text-xs text-muted">{message}</p>}
    </div>
  )
}
