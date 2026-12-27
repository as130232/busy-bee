import { afterEach, describe, expect, it } from 'vitest'

import type { TranscriptSegment } from '../../services/api/client'
import { clearReview, loadNames, loadReview, segmentId, storeNames, storeReview } from './storage'
import { nearestSegment, parseTimeMs, searchTranscript, speakerStats } from './transcript'

const segments: TranscriptSegment[] = [
  { text: 'A+B a+b', speaker: 'A', startMs: 40, endMs: 1000, manuallyEdited: false },
  { text: 'AAAB', speaker: 'A', startMs: 1000, endMs: 2000, manuallyEdited: false },
  { text: 'a+b', speaker: 'B', startMs: 3000, endMs: 4000, manuallyEdited: false, lowConfidence: true },
]

describe('逐字稿定位', () => {
  it('時間碼限非負整數毫秒，保留 0', () => {
    for (const t of ['', null, '1.5', '-1', 'Infinity', '1e2', '9007199254740992']) {
      expect(parseTimeMs(t)).toBeNull()
    }
    expect(parseTimeMs('0')).toBe(0)
    expect(parseTimeMs('01234')).toBe(1234)
  })

  it('處理相接邊界、靜音、超出時長與沒有分段的情況', () => {
    expect(nearestSegment(segments, null)).toBe(-1)
    expect(nearestSegment([], 123)).toBe(-1)
    expect(nearestSegment(segments, 0)).toBe(0)
    expect(nearestSegment(segments, 1000)).toBe(1)
    expect(nearestSegment(segments, 2900)).toBe(2)
    expect(nearestSegment(segments, 5000)).toBe(2)
  })

  it('特殊符號按字面比對，保留原始索引與每一筆命中的位置', () => {
    const all = { query: ' a+b ', speaker: '', low: false, saved: false }
    const found = searchTranscript(segments, all, new Set())
    expect(found.count).toBe(3)
    expect(found.rows).toMatchObject([{ index: 0, first: 0, offsets: [0, 4] }, { index: 2, first: 2, offsets: [0] }])
    const saved = new Set([segmentId(segments[2])])
    const filters = { ...all, speaker: 'B', low: true, saved: true }
    expect(searchTranscript(segments, filters, saved).rows).toMatchObject([{ index: 2 }])
    expect(searchTranscript(segments, filters, new Set()).rows).toHaveLength(0)
    expect(searchTranscript(segments, { ...filters, speaker: 'A' }, saved).rows).toHaveLength(0)
  })

  it('發言比例以段落發言時長為分母，避免除以零', () => {
    const rows = speakerStats(segments)
    expect(rows[0].ms).toBe(1960)
    expect(rows[1].percent).toBeCloseTo(1000 / 2960 * 100)
    expect(speakerStats([{ ...segments[0], endMs: 10 }])[0]).toMatchObject({ ms: 0, percent: 0 })
  })
})

describe('本機回顧資料', () => {
  afterEach(() => localStorage.clear())

  it('名稱限同一人使用，段落收藏及自我指定另以場次隔離', () => {
    const review = { self: 'A', bookmarks: [segmentId(segments[0])], cards: [] }
    storeNames('me', ['王先生'])
    storeReview('me', 'm1', review)
    storeReview('me', 'm2', { ...review, self: 'B' })
    expect(loadNames('other')).toEqual([])
    expect(loadReview('other', 'm1').bookmarks).toEqual([])
    expect(loadReview('me', 'm1')).toEqual(review)
    clearReview('me', 'm1')
    expect(loadReview('me', 'm1').self).toBe('')
    expect(loadReview('me', 'm2').self).toBe('B')
    expect(loadNames('me')).toEqual(['王先生'])
    expect(storeReview('', 'm1', review)).toBe(false)
  })

  it('損壞或格式不符的儲存資料不會中斷頁面', () => {
    localStorage.setItem('bb:review:me:names', '{')
    localStorage.setItem('bb:review:me:meeting:m1', '{"cards":[null,{}],"self":4,"bookmarks":[false]}')
    expect(loadNames('me')).toEqual([])
    expect(loadReview('me', 'm1')).toEqual({ self: '', bookmarks: [], cards: [] })
  })
})
