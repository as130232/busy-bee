import { ChevronDown, NotebookText } from 'lucide-react'
import { useState } from 'react'

import { useApiCall } from '../../hooks/useApiCall'
import { useLibrary } from '../../hooks/useLibrary'
import { ApiError, saveLibrary, type Library } from '../../services/api/client'

interface Props {
  instruction: string
  onChange: (text: string) => void
  disabled: boolean
}

type Templates = NonNullable<Library['templates']>

/** 展開才讀取個人知識庫。指令由編輯器持有，重載模板不會改掉目前的輸入。 */
export function SummaryTemplates(props: Props) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  return (
    <div className="min-w-0">
      <button
        className="btn btn-ghost px-2"
        type="button"
        aria-expanded={open}
        disabled={props.disabled || saving}
        onClick={() => setOpen(!open)}
      >
        <NotebookText className="size-4" />
        摘要模板
        <ChevronDown className={open ? 'size-4 rotate-180' : 'size-4'} />
      </button>
      {open && <TemplateManager {...props} saving={saving} setSaving={setSaving} />}
    </div>
  )
}

function TemplateManager({ instruction, onChange, disabled, saving, setSaving }: Props & {
  saving: boolean
  setSaving: (value: boolean) => void
}) {
  const { library, setLibrary, error, reload } = useLibrary()
  const call = useApiCall()
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [status, setStatus] = useState('')

  function select(value: string) {
    setSelected(value)
    setName(value)
    setConfirming(false)
    setStatus('')
  }

  if (error || conflict) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <span role="alert">{conflict ? '其他頁面已更新知識庫，請重載後再確認模板。' : error}</span>
        <button type="button" className="btn btn-secondary" disabled={disabled} onClick={() => {
          if (selected) select('')
          setConflict(false)
          setLibrary(undefined)
          reload()
        }}>重新載入</button>
      </div>
    )
  }
  if (!library) return <p className="m-0 text-sm text-muted" role="status">讀取模板中…</p>

  const templates = library.templates ?? []
  const current = templates.find((item) => item.name === selected)
  const title = name.trim()
  const text = instruction.trim()
  const duplicate = templates.some((item) => item !== current && item.name.trim().toLowerCase() === title.toLowerCase())
  const hint =
    !current && templates.length >= 20 ? '最多可儲存 20 個模板，請選擇既有模板更新或刪除。'
    : !text ? '請先輸入摘要指令。'
    : [...text].length > 2000 ? '摘要指令不可超過 2,000 字。'
    : [...title].length > 40 ? '模板名稱不可超過 40 字。'
    : duplicate ? '已有同名模板，請換個名稱。'
    : ''
  const unchanged = current?.name === title && current.instruction === text

  async function save(next: Templates, nextName: string) {
    if (!library || saving || disabled) return
    setSaving(true)
    setStatus('')
    try {
      const saved = await call(saveLibrary, { ...library, templates: next })
      setLibrary(saved)
      select(nextName)
      setStatus(nextName ? '模板已儲存' : '模板已刪除')
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true)
      else setStatus('無法儲存模板，請稍後再試。')
    } finally {
      setSaving(false)
    }
  }

  function storeInstruction() {
    if (!title || hint || unchanged) return
    const entry = { name: title, instruction: text }
    void save(current ? templates.map((item) => item === current ? entry : item) : [...templates, entry], title)
  }

  return (
    <fieldset disabled={disabled || saving} className="flex min-w-0 flex-col gap-2 border-none p-0 text-sm">
      {templates.length > 0 && (
        <div className="flex gap-2">
          <select aria-label="選擇摘要模板" className="input flex-1" value={selected} onChange={(e) => select(e.target.value)}>
            <option value="">新增模板（{templates.length} / 20）</option>
            {templates.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select>
          <button type="button" className="btn btn-secondary" disabled={!current} onClick={() => {
            if (!current) return
            onChange(current.instruction)
            select(current.name)
            setStatus('已套用到摘要指令')
          }}>套用</button>
        </div>
      )}
      {current && <p className="m-0 line-clamp-3 whitespace-pre-wrap text-xs wrap-anywhere text-muted">{current.instruction}</p>}
      {confirming && current ? (
        <>
          <p className="m-0 wrap-anywhere">確定刪除「{current.name}」？目前的摘要指令會保留。</p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>取消</button>
            <button type="button" className="btn btn-danger" onClick={() => void save(templates.filter((item) => item !== current), '')}>確認刪除</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <input
              className="input flex-1"
              aria-label="模板名稱"
              placeholder="模板名稱"
              value={name}
              onChange={(e) => { setName(e.target.value); setStatus('') }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault() }}
            />
            <button type="button" className="btn btn-secondary px-3" disabled={!title || !!hint || unchanged} onClick={storeInstruction}>
              {current ? '更新模板' : '儲存模板'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">{hint || (current ? '更新會以目前的摘要指令取代模板內容。' : '將目前的摘要指令存成個人模板。')}</span>
            {current && <button type="button" className="btn btn-ghost px-2 text-danger" onClick={() => { setConfirming(true); setStatus('') }}>刪除模板</button>}
          </div>
        </>
      )}
      {(saving || status) && <span role="status" className="text-xs">{saving ? '儲存中…' : status}</span>}
    </fieldset>
  )
}
