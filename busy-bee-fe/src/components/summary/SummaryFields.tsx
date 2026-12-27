import type { SummaryDocument } from '../../services/api/client'

type Section = SummaryDocument['sections'][number]

function withPin(doc: SummaryDocument, type: string, keep: boolean): SummaryDocument {
  const pins = new Set(doc.pins)
  if (keep) pins.add(type)
  else pins.delete(type)
  return { ...doc, pins: [...pins] }
}

export function SummaryFields({ doc, onChange }: {
  doc: SummaryDocument
  onChange: (value: SummaryDocument) => void
}) {
  const pin = (type: string, label: string) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs">
      <input
        type="checkbox" className="size-4 shrink-0 accent-accent" aria-label={'保留' + label}
        checked={doc.pins.includes(type)} onChange={(e) => onChange(withPin(doc, type, e.target.checked))}
      />
      AI 重寫時保留{type === '$summary' ? '簡述' : '此區塊'}
    </label>
  )

  // 只覆寫文字，保留各重點原有的講者、時間碼及區塊識別。
  const edit = (index: number, section: Section) => {
    const sections = doc.sections.map((current, i) => i === index ? section : current)
    onChange(withPin({ ...doc, sections }, section.type, true))
  }

  return (
    <div>
      <label className="block font-medium">
        簡述
        <textarea className="input mt-1 h-auto py-2 font-normal" rows={3} maxLength={4000} value={doc.summary}
          onChange={(e) => onChange(withPin({ ...doc, summary: e.target.value }, '$summary', true))} />
      </label>
      {pin('$summary', '簡述')}
      {doc.sections.map((section, i) => (
        <details key={i} className="border-t border-border">
          <summary className="cursor-pointer py-3 font-medium">
            {section.title || '未命名區塊'} · {section.items.length} 項
            {doc.pins.includes(section.type) && <span className="ml-2 text-xs text-accent-fg">已保留</span>}
          </summary>
          <input className="input" aria-label={`第 ${i + 1} 區標題`} value={section.title}
            onChange={(e) => edit(i, { ...section, title: e.target.value })} />
          {pin(section.type, section.title)}
          {section.items.map((point, j) => {
            const label = `${section.title}重點 ${j + 1}`
            const changePoint = (key: 'heading' | 'text', value: string) => {
              const items = section.items.map((item, idx) => idx === j ? { ...item, [key]: value } : item)
              edit(i, { ...section, items })
            }
            return (
              <div key={j} className="mb-3 space-y-1">
                <p className="text-xs text-muted">重點 {j + 1}</p>
                {point.heading !== undefined && (
                  <input className="input" aria-label={label + ' 標題'} value={point.heading}
                    onChange={(e) => changePoint('heading', e.target.value)} />
                )}
                <textarea className="input h-auto py-2" rows={3} aria-label={label} value={point.text}
                  onChange={(e) => changePoint('text', e.target.value)} />
              </div>
            )
          })}
        </details>
      ))}
    </div>
  )
}
