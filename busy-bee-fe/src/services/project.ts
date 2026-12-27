import type { HistoryEntry, Term } from './api/client'

export function upsertTerm(terms: Term[], term: Term) {
  const match = terms.findIndex((t) => t.word.toLowerCase() === term.word.toLowerCase())
  if (match < 0) return [...terms, term]
  return terms.map((t, i) => i === match ? term : t)
}

export function prepareMeeting(entries: HistoryEntry[]) {
  if (!entries.length) return []
  const lines = ['下列為過去的討論，請與本場新決議分開。']
  for (const e of entries.slice(0, 5)) {
    lines.push(new Date(e.date).toLocaleDateString('zh-TW') + '　' + e.title, e.summary)
    for (const s of e.sections) {
      for (const point of s.items.slice(0, 6)) {
        lines.push(s.title + '　' + [point.heading, point.text].filter(Boolean).join('　'))
      }
    }
    for (const item of e.pending) lines.push('待追蹤　' + item)
  }
  const body = Array.from(lines.join('\n'))
  const text = body.length > 10000 ? body.slice(0, 9980).join('') + '\n（內容過長，已截短）' : body.join('')
  return [{ title: '專案會前摘要與待追蹤事項', text }]
}
