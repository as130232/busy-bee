import { afterEach, describe, expect, it, vi } from 'vitest'

import { dismissRecordingNotice, guardNavigation, isRecordingNoticeOpen, setRecordingActive } from './recordingGuard'

afterEach(() => {
  setRecordingActive(false)
  dismissRecordingNotice()
})

describe('recordingGuard', () => {
  it('沒在錄音時不攔截導覽', () => {
    const e = { preventDefault: vi.fn() }
    guardNavigation(e)
    expect(e.preventDefault).not.toHaveBeenCalled()
    expect(isRecordingNoticeOpen()).toBe(false)
  })

  it('錄音中攔截導覽並開啟提醒', () => {
    setRecordingActive(true)
    const e = { preventDefault: vi.fn() }
    guardNavigation(e)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(isRecordingNoticeOpen()).toBe(true)
    dismissRecordingNotice()
    expect(isRecordingNoticeOpen()).toBe(false)
  })
})
