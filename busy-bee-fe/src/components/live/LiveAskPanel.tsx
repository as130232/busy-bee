import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { LoaderCircle, Send } from 'lucide-react'

import { isMark, type LiveSession, type SessionState } from '../../live/session'
import { SuggestionButtons, SuggestionResult } from './LiveControls'

const questions = [
  ['剛才重點', '剛才幾分鐘的重點是什麼？'],
  ['已定案', '這場會議已經決定哪些事項？'],
  ['待辦分工', '誰負責哪些待辦事項？期限是什麼時候？'],
]

/** 有來源的問答、使用者標記與僅供參考的 AI 建議分開呈現。 */
export function LiveAskPanel({ state, session }: { state: SessionState; session: LiveSession }) {
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const { qa, asking, askError, suggestion } = state
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0
  }, [qa, asking, askError, suggestion])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim() || asking) return
    void session.ask(q)
    setQ('')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto" ref={box}>
        <SuggestionButtons busy={!!suggestion?.busy} onSuggest={(mode, tone) => session.suggest(mode, tone)} />
        <SuggestionResult suggestion={suggestion} />
        <div role="group" aria-label="快速提問" className="flex flex-wrap items-center gap-1 text-xs">
          <span className="mr-1 text-muted">快速提問</span>
          {questions.map(([label, prompt]) => (
            <button key={label} type="button" className="btn btn-secondary h-8 px-2 text-xs"
              disabled={asking} onClick={() => void session.ask(prompt)}>
              {label}
            </button>
          ))}
        </div>
        {asking && (
          <p role="status" className="m-0 flex items-center gap-1.5 text-sm text-muted">
            <LoaderCircle className="size-4 animate-spin" />
            思考中…
          </p>
        )}
        {askError && <p role="alert" className="m-0 text-sm text-danger">{askError}</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {qa.slice().reverse().map((item, i) => (
            <li key={qa.length - i} className="flex flex-col gap-1 break-words">
              <p className="m-0 text-sm font-medium">{isMark(item) ? item.question : '提問 · ' + item.question}</p>
              <p className="m-0 text-sm leading-6 whitespace-pre-wrap">{item.answer}</p>
              {item.sources.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {item.sources.map((s, j) => (
                    <span key={j} className="rounded-full bg-surface-hover px-2 py-0.5 text-xs text-muted">
                      {s.type === 'transcript' ? `逐字稿 ${s.label}` : `資料：${s.label}`}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="m-0 text-xs text-muted">
          {state.temporary ? '問答與標記在會議結束後清除。' : '會議中筆記保留最近 50 筆問答與標記。'}
        </p>
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className="input min-w-0 flex-1"
          placeholder="問這場會議的內容…"
          aria-label="會議中提問"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="submit" className="btn btn-primary w-11 px-0" aria-label="送出提問" disabled={!q.trim() || asking}>
          <Send className="size-4" />
        </button>
      </form>
    </div>
  )
}
