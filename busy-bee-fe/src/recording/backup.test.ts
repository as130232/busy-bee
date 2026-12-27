import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { claimDraft, listDrafts, startBackup } from './backup'

const settings = { ownerId: 'alice', scenario: 'idea', language: 'en-US' } as const
const locks = new Set<string>()

beforeEach(() => {
  locks.clear()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      async request(name: string, _: unknown, cb: (lock: unknown) => Promise<void>) {
        if (locks.has(name)) return cb(null)
        locks.add(name)
        try {
          await cb({ name })
        } finally {
          locks.delete(name)
        }
      },
      query: async () => ({ held: Array.from(locks, (name) => ({ name })) }),
    },
  })
})

afterEach(() => { vi.restoreAllMocks() })

describe('一般錄音備份', () => {
  it('跨批次救回時不會一次載入整場原始音訊', async () => {
    const recording = startBackup(settings, 'audio/webm', vi.fn())
    const chunks = Array.from({ length: 135 }, (_, n) => String(n) + ',')
    for (const chunk of chunks) recording.append(new Blob([chunk]))
    await recording.release()
    const claimed = await claimDraft('alice', recording.draft.id)
    const getAll = vi.spyOn(IDBObjectStore.prototype, 'getAll')
    expect(await (await claimed.file()).text()).toBe(chunks.join(''))
    expect(getAll).not.toHaveBeenCalled()
    await claimed.remove()
  })

  it('寫入、還原、刪除皆限定登入者，依序組回原始格式和錄音設定', async () => {
    const recording = startBackup(settings, 'audio/mp4', vi.fn())
    recording.append(new Blob(['abc']))
    recording.append(new Blob(['def']))
    await recording.release()
    const [draft] = await listDrafts('alice')
    expect(draft).toMatchObject({ ...settings, bytes: 6 })
    expect(await listDrafts('bob')).toEqual([])
    await expect(claimDraft('bob', draft.id)).rejects.toThrow()
    const backup = await claimDraft('alice', draft.id)
    const file = await backup.file()
    expect(file.name).toMatch(/\.m4a$/)
    expect(file.type).toBe('audio/mp4')
    expect(await file.text()).toBe('abcdef')
    await backup.remove()
    expect(await listDrafts('alice')).toEqual([])
    await expect(claimDraft('alice', draft.id)).rejects.toThrow()
  })

  it('另一個分頁錄音中或上傳中均無法搶走備份，失敗離開後仍可救回', async () => {
    const recording = startBackup(settings, 'audio/webm', vi.fn())
    recording.append(new Blob(['abc']))
    await expect(claimDraft('alice', recording.draft.id)).rejects.toThrow(/其他分頁/)
    await recording.release()
    const backup = await claimDraft('alice', recording.draft.id)
    expect(await listDrafts('alice')).toEqual([])
    await expect(claimDraft('alice', recording.draft.id)).rejects.toThrow(/其他分頁/)
    await backup.release()
    expect(await listDrafts('alice')).toHaveLength(1)
    const retry = await claimDraft('alice', recording.draft.id)
    await backup.remove() // 舊分頁的控制權已釋放，不能再刪除。
    expect(await (await retry.file()).text()).toBe('abc')
    await retry.remove()
  })

  it('備份途中失敗只警告一次、保留連續的前段，不把後段拼到中斷處', async () => {
    const warn = vi.fn()
    const recording = startBackup(settings, 'audio/webm', warn)
    const broken = new Blob(['bad'])
    vi.spyOn(broken, 'arrayBuffer').mockRejectedValue(new Error('無法讀取'))
    recording.append(new Blob(['abc']))
    recording.append(broken)
    recording.append(new Blob(['xyz']))
    await recording.release()
    expect(warn).toHaveBeenCalledTimes(1)
    const backup = await claimDraft('alice', recording.draft.id)
    expect(await (await backup.file()).text()).toEqual('abc')
    await backup.remove()
  })

  it('確認捨棄會等最後一筆寫入完成，避免殘留片段', async () => {
    const recording = startBackup(settings, 'audio/webm', vi.fn())
    recording.append(new Blob(['abc']))
    await recording.remove()
    expect(await listDrafts('alice')).toEqual([])
  })
})
