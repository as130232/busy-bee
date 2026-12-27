import type { SummaryDocument } from '../../services/api/client'
import { SummarySections } from '../SummarySections'

type Section = SummaryDocument['sections'][number]

// 不同端點回傳的 JSON 欄位順序可能不同，逐項比對內容與來源資訊。
function unchanged(a: Section | undefined, b: Section | undefined): boolean {
  if (!a || !b || a.type !== b.type || a.title !== b.title || a.items.length !== b.items.length) return false
  return a.items.every((item, i) => {
    const next = b.items[i]
    return item.text === next.text && item.heading === next.heading
      && item.speaker === next.speaker && item.startMs === next.startMs
  })
}

function DocumentView({ doc, names }: { doc: SummaryDocument; names: Record<string, string> }) {
  const kept = doc.pins.map((type) =>
    type === '$summary' ? '簡述' : doc.sections.find((section) => section.type === type)?.title,
  ).filter(Boolean)
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{kept.length ? '保留 ' + kept.join('、') : '沒有保留項目'}</p>
      {doc.summary && <p className="whitespace-pre-wrap">{doc.summary}</p>}
      <SummarySections sections={doc.sections} speakerNames={names} bare />
    </div>
  )
}

export function SummaryPreview({ current, next, names, restoring }: {
  current: SummaryDocument
  next: SummaryDocument
  names: Record<string, string>
  restoring: boolean
}) {
  const changes = new Set<string>()
  if (current.summary !== next.summary) changes.add('簡述')
  if (current.pins.length !== next.pins.length || current.pins.some((pin) => !next.pins.includes(pin))) {
    changes.add('保留設定')
  }
  for (let i = 0; i < Math.max(current.sections.length, next.sections.length); i++) {
    const a = current.sections[i]
    const b = next.sections[i]
    if (!unchanged(a, b)) {
      if (a) changes.add(a.title)
      if (b) changes.add(b.title)
    }
  }
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{restoring ? '還原預覽' : '草稿預覽'}</h3>
      <p className="text-xs leading-5 text-muted">
        {changes.size ? '變更項目包含' + [...changes].join('、') + '。' : '內容與目前摘要相同。'}
        確認後會取代目前摘要與保留設定，逐字稿和待辦維持原樣。
      </p>
      <details className="rounded-lg border border-border px-3 open:pb-3">
        <summary className="cursor-pointer py-3">對照目前摘要</summary>
        <DocumentView doc={current} names={names} />
      </details>
      <div className="rounded-lg bg-bg p-3">
        <DocumentView doc={next} names={names} />
      </div>
    </div>
  )
}
