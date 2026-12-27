import { useState } from 'react'
import { Plus, X } from 'lucide-react'

import { useApiCall } from '../hooks/useApiCall'
import { useLibrary } from '../hooks/useLibrary'
import { ApiError, saveLibrary, type Library, type Project, type Term } from '../services/api/client'
import { upsertTerm } from '../services/project'
import { ProjectHistory } from './ProjectHistory'

function Terms({ terms, onChange }: { terms: Term[]; onChange: (terms: Term[]) => void }) {
  const [word, setWord] = useState('')
  const [alias, setAlias] = useState('')
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted">詞彙 {terms.length} / 80　同名詞再次加入會更新常見誤字。</span>
      <div className="flex flex-wrap gap-2">
        {terms.map((t) => (
          <span key={t.word} className="inline-flex max-w-full items-center gap-1 rounded-xl bg-bg px-2 text-sm">
            <button type="button" className="min-h-11 min-w-0 py-2 wrap-anywhere" onClick={() => { setWord(t.word); setAlias(t.alias) }}>
              {t.word}{t.alias ? ' ← ' + t.alias : ''}
            </button>
            <button type="button" aria-label={'移除 ' + t.word} className="grid size-11 shrink-0 place-items-center text-muted" onClick={() => onChange(terms.filter((item) => item !== t))}><X size={14} /></button>
          </span>
        ))}
      </div>
      <form className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-[26rem]:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => {
        e.preventDefault()
        if (!word.trim()) return
        const next = upsertTerm(terms, { word: word.trim(), alias: alias.trim() })
        if (next.length > 80) return
        onChange(next)
        setWord('')
        setAlias('')
      }}>
        <input className="input col-span-2 min-[26rem]:col-span-1" aria-label="正確詞彙" value={word} maxLength={64} placeholder="正確詞彙" onChange={(e) => setWord(e.target.value)} />
        <input className="input min-w-0" aria-label="常見誤字" value={alias} maxLength={64} placeholder="誤字（選填）" onChange={(e) => setAlias(e.target.value)} />
        <button className="btn btn-secondary shrink-0 px-3" aria-label="加入詞彙" disabled={!word.trim() || (terms.length >= 80 && !terms.some((t) => t.word.toLowerCase() === word.trim().toLowerCase()))}><Plus size={18} /></button>
      </form>
    </div>
  )
}

export function LibrarySettings() {
  const { library, error, reload, setLibrary } = useLibrary()
  const [draft, setDraft] = useState<Library>()
  const [selected, setSelected] = useState('')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const call = useApiCall()
  const data = draft ?? library
  if (error) return <button className="btn btn-secondary" onClick={reload}>{error}，重試</button>
  if (!data || !library) return <div className="text-sm text-muted">讀取知識庫…</div>
  const project = data.projects.find((p) => p.id === selected)
  const change = (value: Library) => {
    setDraft(value)
    setFeedback('')
    setConfirmRemove(false)
  }
  const update = (value: Partial<Project>) => change({
    ...data,
    projects: data.projects.map((p) => p.id === selected ? { ...p, ...value } : p),
  })
  const create = () => {
    const id = crypto.randomUUID()
    change({ ...data, projects: [...data.projects, { id, name: '', background: '', terms: [] }] })
    setSelected(id)
  }
  const save = async () => {
    setSaving(true)
    try {
      const result = await call(saveLibrary, data)
      setLibrary(result)
      setDraft(undefined)
      setFeedback('已儲存')
    } catch (e) {
      setFeedback(e instanceof ApiError && e.status === 409 ? '其他頁面已更新資料，請重新載入再編輯。' : '儲存失敗，請檢查內容後重試。')
    } finally {
      setSaving(false)
    }
  }
  const missingName = data.projects.some((p) => !p.name.trim())

  return (
    <div>
      <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3 border-none p-0 text-sm">
        <p className="m-0 text-xs leading-5 text-muted">個人詞彙套用到所有錄音。選取專案後，該專案的詞彙與資料會提供給辨識及 AI 助理，僅供本人使用。</p>
        <div className="flex gap-2">
          <select className="input min-w-0 flex-1" aria-label="知識庫範圍" value={selected} onChange={(e) => { setSelected(e.target.value); setConfirmRemove(false) }}>
            <option value="">個人詞彙</option>
            {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name || '未命名專案'}</option>)}
          </select>
          <button type="button" onClick={create} disabled={data.projects.length >= 30 || missingName} className="btn btn-secondary">新增專案</button>
        </div>
        {project && (
          <>
            <input className="input" aria-label="專案名稱" placeholder="專案名稱" value={project.name} maxLength={60} onChange={(e) => update({ name: e.target.value })} />
            <textarea className="input h-auto py-3" rows={5} aria-label="專案背景" placeholder="背景、規格、限制、常見問題…" maxLength={10000} value={project.background} onChange={(e) => update({ background: e.target.value })} />
          </>
        )}
        <Terms key={selected} terms={project?.terms ?? data.terms} onChange={(terms) => project ? update({ terms }) : change({ ...data, terms })} />
        {project && (
          <button type="button" className="btn btn-ghost self-start text-danger" onClick={() => {
            if (!confirmRemove) return setConfirmRemove(true)
            change({ ...data, projects: data.projects.filter((p) => p.id !== project.id) })
            setSelected('')
          }}>{confirmRemove ? '確認移除專案與詞彙，保留所有會議' : '移除專案'}</button>
        )}
        <label className="flex flex-col gap-2 border-t border-border pt-3">
          錄音保存方式（所有專案）
          <select className="input" value={data.retention} onChange={(e) => change({ ...data, retention: e.target.value as Library['retention'] })}>
            <option value="keep">保留錄音及文字</option>
            <option value="week">完成後保留錄音 7 天</option>
            <option value="month">完成後保留錄音 30 天</option>
            <option value="text">完成後只留文字</option>
          </select>
        </label>
        <p className="m-0 text-xs leading-5 text-muted">套用於儲存後才完成處理的會議。已完成的紀錄維持原設定。到期後於服務運行時清除，清除後無法回放及重聽校正。</p>
        {draft && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => { setDraft(undefined); setSelected(''); setFeedback(''); reload() }}>放棄並重載</button>
            <button type="button" className="btn btn-primary flex-1" disabled={missingName} onClick={() => void save()}>{saving ? '儲存中…' : '儲存變更'}</button>
          </div>
        )}
        {missingName && <p className="m-0 text-xs text-warning">請填寫專案名稱後儲存。</p>}
        {feedback && <p className="m-0 text-xs" role="status">{feedback}</p>}
      </fieldset>
      {project && library.projects.some((p) => p.id === selected) && (
        <div className="mt-4 border-t border-border pt-4"><ProjectHistory key={selected} projectId={selected} /></div>
      )}
    </div>
  )
}
