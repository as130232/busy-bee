import type { TranscriptSegment } from '../../services/api/client'
import { segmentId } from './storage'

export function parseTimeMs(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const ms = Number(value)
  return Number.isSafeInteger(ms) ? ms : null
}

/** 優先命中正在發言的段落。空檔或超出錄音範圍時選時間最接近的一段。 */
export function nearestSegment(segments: TranscriptSegment[], ms: number | null) {
  if (ms === null) return -1
  let best = -1
  let gap = Infinity
  for (const [i, segment] of segments.entries()) {
    if (segment.startMs <= ms && ms < segment.endMs) return i
    const distance = Math.min(Math.abs(segment.startMs - ms), Math.abs(segment.endMs - ms))
    if (distance < gap) {
      gap = distance
      best = i
    }
  }
  return best
}

export type Filters = { query: string, speaker: string, low: boolean, saved: boolean }

export function searchTranscript(segments: TranscriptSegment[], filters: Filters, saved: Set<string>) {
  // 不讓輸入被當正規表示式執行。以原始文字的 offset 標記，避免轉換大小寫後 Unicode 字元長度改變。
  const literal = filters.query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = literal ? new RegExp(literal, 'giu') : null
  const rows = []
  let count = 0
  for (const [index, segment] of segments.entries()) {
    if (filters.speaker && segment.speaker !== filters.speaker) continue
    if (filters.low && !segment.lowConfidence) continue
    if (filters.saved && !saved.has(segmentId(segment))) continue
    const offsets = pattern ? Array.from(segment.text.matchAll(pattern), (m) => m.index) : []
    if (pattern && !offsets.length) continue
    // 保留原始 index，篩選後的段落仍要 PATCH 正確的位置。
    rows.push({ index, segment, offsets, first: count })
    count += offsets.length
  }
  return { rows, count }
}

export function speakerStats(segments: TranscriptSegment[]) {
  const totals = new Map<string, number>()
  let sum = 0
  for (const { speaker, startMs, endMs } of segments) {
    const ms = Math.max(0, endMs - startMs)
    totals.set(speaker, (totals.get(speaker) ?? 0) + ms)
    sum += ms
  }
  return Array.from(totals, ([code, ms]) => ({ code, ms, percent: sum ? 100 * ms / sum : 0 }))
}
