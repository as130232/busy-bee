import type { TranscriptSegment } from '../../services/api/client'

// 名稱只作下次手動改名的候選，同一講者代號跨會議沒有身分關聯。
function prefix(userId: string) {
  return `bb:review:${encodeURIComponent(userId)}:`
}

export function segmentId(segment: TranscriptSegment) {
  return `${segment.startMs}-${segment.endMs}-${segment.speaker}`
}

export const studyModes = {
  'translate-zh': '翻成中文',
  'translate-en': '翻成英文',
  coach: '英文表達建議',
}
export type StudyMode = keyof typeof studyModes

export interface StudyCard {
  segmentId: string
  mode: StudyMode
  source: string
  result: string
}

export interface Review {
  self: string
  bookmarks: string[]
  cards: StudyCard[]
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []
}

export function loadNames(userId: string) {
  return userId ? strings(read(prefix(userId) + 'names')) : []
}

export function storeNames(userId: string, names: string[]) {
  return !!userId && write(prefix(userId) + 'names', names.slice(0, 12))
}

function meetingKey(userId: string, meetingId: string) {
  return prefix(userId) + 'meeting:' + encodeURIComponent(meetingId)
}

export function loadReview(userId: string, meetingId: string): Review {
  const data = userId ? read(meetingKey(userId, meetingId)) as Partial<Review> | null : null
  return {
    self: typeof data?.self === 'string' ? data.self : '',
    bookmarks: strings(data?.bookmarks),
    cards: Array.isArray(data?.cards) ? data.cards.filter((card) =>
      card && typeof card.segmentId === 'string' && typeof card.mode === 'string'
      && Object.hasOwn(studyModes, card.mode) && typeof card.source === 'string' && typeof card.result === 'string'
    ) : [],
  }
}

export function storeReview(userId: string, meetingId: string, review: Review) {
  return !!userId && write(meetingKey(userId, meetingId), review)
}

export function clearReview(userId: string, meetingId: string) {
  try {
    localStorage.removeItem(meetingKey(userId, meetingId))
  } catch {
    // 裝置停用本機儲存時，仍允許使用者刪除伺服器上的紀錄。
  }
}
