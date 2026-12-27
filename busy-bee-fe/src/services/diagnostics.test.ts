import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  clearDiagnostics, diagnosticLimit, getDiagnostics, installDiagnostics, recordDiagnostic,
} from './diagnostics'

const key = 'bb:diagnostics:v1'

afterEach(() => {
  vi.unstubAllGlobals()
  clearDiagnostics()
})

describe('前端錯誤診斷', () => {
  it('捕捉全域例外與 Promise 拒絕，不保存網址、任意名稱或錯誤內容，卸載後停止監聽', () => {
    const target = new EventTarget() as Window
    const stop = installDiagnostics(target)
    const error = new TypeError('private transcript')
    error.name = 'private title'
    const event = new ErrorEvent('error', { error, filename: 'https://private.test', message: 'private token' })
    target.dispatchEvent(event)
    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: { name: 'private' } }))
    stop()
    target.dispatchEvent(event)

    expect(getDiagnostics()).toEqual([
      { time: expect.any(Number), version: 'dev', source: 'unhandledrejection', kind: 'Unknown' },
      { time: expect.any(Number), version: 'dev', source: 'error', kind: 'TypeError' },
    ])
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual(getDiagnostics())
  })

  it('只保留最新紀錄，可以清除目前分頁的診斷', () => {
    recordDiagnostic('react', new RangeError())
    for (let i = 0; i < diagnosticLimit; i++) recordDiagnostic('error', null)
    expect(getDiagnostics()).toHaveLength(diagnosticLimit)
    expect(getDiagnostics().some((entry) => entry.kind === 'RangeError')).toBe(false)
    clearDiagnostics()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(getDiagnostics()).toHaveLength(0)
  })

  it('重新載入只還原符合格式的欄位與種類', async () => {
    const entry = { time: 100, version: 'aZ_4x-23', source: 'react', kind: 'Error' }
    sessionStorage.setItem(key, JSON.stringify([
      { ...entry, token: 'private' },
      { ...entry, kind: 'private' },
      { ...entry, version: 'https://private.test' },
      { ...entry, time: 9e15 },
      null,
    ]))
    vi.resetModules()
    const restored = await import('./diagnostics')
    expect(restored.getDiagnostics()).toEqual([entry])
  })

  it('瀏覽器拒絕儲存和無法讀取的例外物件都不會再產生錯誤', () => {
    vi.stubGlobal('sessionStorage', undefined)
    const { proxy, revoke } = Proxy.revocable({}, {})
    revoke()
    recordDiagnostic('unhandledrejection', proxy)
    expect(getDiagnostics()[0]?.kind).toBe('Unknown')
    clearDiagnostics()
    expect(getDiagnostics()).toHaveLength(0)
  })
})
