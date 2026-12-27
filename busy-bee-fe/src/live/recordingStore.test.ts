import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RecordingStore } from './recordingStore'

let n = 0
let store: RecordingStore
let ownerId: string | undefined
const verifyLegacy = vi.fn(async (_owner: string, _id: string) => false)

beforeEach(() => {
  ownerId = 'a'
  verifyLegacy.mockClear()
  store = new RecordingStore(`test-${++n}`, { ownerId: () => ownerId, verifyLegacy })
})

const meta = { ownerId: 'a', meetingId: 'm1', title: '週會', startedAt: 1000, mimeType: 'audio/webm' }

describe('RecordingStore', () => {
  it('依序存 chunk、組回完整錄音', async () => {
    await store.begin(meta)
    await store.appendChunk('m1', new Blob(['ab']))
    await store.appendChunk('m1', new Blob(['cd']))
    const rec = await store.getRecording('m1')
    expect(rec?.type).toBe('audio/webm')
    expect(await rec?.text()).toBe('abcd')
  })

  it('列出未完成場次（含最新筆記快照），刪除後清空', async () => {
    await store.begin(meta)
    await store.saveNotes('m1', { notes: { current: 'c', points: ['p'] }, qa: [] })
    await store.appendChunk('m1', new Blob(['x']))
    const list = await store.list()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ meetingId: 'm1', title: '週會', notes: { notes: { current: 'c' } } })
    await store.remove('m1')
    expect(await store.list()).toEqual([])
    expect(await store.getRecording('m1')).toBeNull()
  })

  it('不同場次互不影響', async () => {
    await store.begin(meta)
    await store.begin({ ...meta, meetingId: 'm2' })
    await store.appendChunk('m1', new Blob(['1']))
    await store.appendChunk('m2', new Blob(['2']))
    await store.remove('m1')
    expect(await (await store.getRecording('m2'))?.text()).toBe('2')
  })
})

async function legacy() {
  await store.list() // 建立原版 schema
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(`test-${n}`, 1)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction(['sessions', 'chunks'], 'readwrite')
      tx.objectStore('sessions').add({ meetingId: 'old', title: '舊錄音', startedAt: 100, mimeType: 'audio/webm' })
      tx.objectStore('chunks').add({ meetingId: 'old', data: new TextEncoder().encode('legacy').buffer })
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
    req.onerror = () => reject(req.error)
  })
}

it('切換帳號後不能列出、讀取、更動或刪除他人錄音', async () => {
  await store.begin(meta)
  await store.appendChunk('m1', new Blob(['私密']))
  ownerId = 'b'
  expect(await store.list()).toEqual([])
  expect(await store.getRecording('m1')).toBeNull()
  await expect(store.appendChunk('m1', new Blob(['b']))).rejects.toThrow()
  await expect(store.saveNotes('m1', { notes: { current: 'b', points: [] }, qa: [] })).rejects.toThrow()
  await store.remove('m1')
  ownerId = undefined
  await store.remove('m1')
  expect(await store.list()).toEqual([])
  expect(verifyLegacy).not.toHaveBeenCalled()
  ownerId = 'a'
  expect(await (await store.getRecording('m1'))?.text()).toBe('私密')
})

it('舊版備份僅在 API 確認擁有權後可見，離線與驗證失敗保留資料', async () => {
  await legacy()
  verifyLegacy.mockRejectedValueOnce(new Error('offline'))
  expect(await store.list()).toEqual([])
  expect(await store.list()).toEqual([])
  await store.remove('old')
  expect(await store.getRecording('old')).toBeNull()
  ownerId = 'b'
  verifyLegacy.mockResolvedValueOnce(true)
  expect(await store.list()).toMatchObject([{ title: '舊錄音', ownerId: 'b' }])
  expect(await (await store.getRecording('old'))?.text()).toBe('legacy')
  expect(verifyLegacy).toHaveBeenLastCalledWith('b', 'old')
  ownerId = 'a'
  expect(await store.list()).toEqual([])
  expect(verifyLegacy).toHaveBeenCalledTimes(3)
})

it('驗證舊版備份途中換帳號，不顯示或綁定該份備份', async () => {
  await legacy()
  verifyLegacy.mockImplementationOnce(async () => {
    ownerId = 'b'
    return true
  })
  expect(await store.list()).toEqual([])
  expect(await store.list()).toEqual([])
  expect(verifyLegacy).toHaveBeenCalledTimes(2)
})
