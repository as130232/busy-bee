import { useState } from 'react'

import type { SummaryDocument, SummaryPrompt } from '../../services/api/client'
import { SummaryTemplates } from './SummaryTemplates'

export function SummaryGenerate({ doc, instruction, onInstruction, disabled, onGenerate }: {
  doc: SummaryDocument
  instruction: string
  onInstruction: (text: string) => void
  disabled: boolean
  onGenerate: (input: Omit<SummaryPrompt, 'revision'>) => void
}) {
  const [sectionIndex, setSectionIndex] = useState<number>()
  const [pointIndex, setPointIndex] = useState<number>()
  const section = sectionIndex === undefined ? undefined : doc.sections[sectionIndex]
  const generate = () => {
    if (disabled || (section && doc.pins.includes(section.type))) return
    const input: Omit<SummaryPrompt, 'revision'> = { instruction: instruction.trim() }
    if (sectionIndex !== undefined) input.sectionIndex = sectionIndex
    if (pointIndex !== undefined) input.pointIndex = pointIndex
    onGenerate(input)
  }

  return (
    <div className="space-y-3">
      <p className="text-xs leading-5 text-muted">
        AI 依已儲存的逐字稿重寫，並參考會前資料與專案詞彙。生成後可先預覽。要重寫已保留的內容，請先到手動編輯取消勾選並儲存。
      </p>
      <label className="block">重寫範圍
        <select className="input mt-1" value={sectionIndex ?? ''} disabled={disabled} onChange={(e) => {
          setSectionIndex(e.target.value === '' ? undefined : Number(e.target.value))
          setPointIndex(undefined)
        }}>
          <option value="">整份摘要</option>
          {doc.sections.map((s, i) => {
            const pinned = doc.pins.includes(s.type)
            return <option key={i} value={i} disabled={pinned}>{s.title}{pinned ? '（已保留）' : ''}</option>
          })}
        </select>
      </label>
      {section && (
        <label className="block">選擇重點
          <select className="input mt-1" value={pointIndex ?? ''} disabled={disabled}
            onChange={(e) => setPointIndex(e.target.value === '' ? undefined : Number(e.target.value))}>
            <option value="">整個區塊</option>
            {section.items.map((item, i) => (
              <option key={i} value={i}>重點 {i + 1} · {(item.heading || item.text).slice(0, 40)}</option>
            ))}
          </select>
        </label>
      )}
      <SummaryTemplates instruction={instruction} onChange={onInstruction} disabled={disabled} />
      <label className="block">重寫指令
        <textarea
          className="input mt-1 h-auto py-2" rows={3} maxLength={2000} value={instruction} disabled={disabled}
          placeholder="例如，先列決議，再列需要追蹤的問題。" onChange={(e) => onInstruction(e.target.value)}
        />
      </label>
      <button className="btn btn-primary w-full" type="button" disabled={disabled} onClick={generate}>產生摘要草稿</button>
    </div>
  )
}
