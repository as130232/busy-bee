import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api/client', () => ({
  createMeeting: vi.fn(), completeUpload: vi.fn(), assignProject: vi.fn(), deleteMeeting: vi.fn(),
}))

import { assignProject, completeUpload, createMeeting, deleteMeeting } from './api/client'
import { uploadAudio } from './upload'

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function setupUpload() {
  const file = new File(['data'], 'meeting.wav', { type: 'audio/wav' })
  const meeting = { id: 'new' }
  vi.mocked(createMeeting).mockResolvedValue({ meeting, upload: { url: '/upload', headers: {} } } as never)
  vi.mocked(completeUpload).mockResolvedValue({ meeting } as never)
  const send = vi.fn()
  vi.stubGlobal('XMLHttpRequest', class {
    upload = {}
    status = 200
    onload?: () => void
    open() {}
    send(file: File) {
      send(file)
      this.onload?.()
    }
  })
  return { file, send }
}

describe('uploadAudio', () => {
  // 稽核 F3：超過 200MB 要在傳之前就擋下，而不是傳完才收到 GCS 400
  it('超過 200MB 直接拒絕，不建立會議', async () => {
    const file = new File(['x'], 'big.wav', { type: 'audio/wav' })
    Object.defineProperty(file, 'size', { value: 200 * 1024 * 1024 + 1 })
    await expect(uploadAudio('tok', 't', file, () => {})).rejects.toThrow('檔案超過 200MB')
    expect(createMeeting).not.toHaveBeenCalled()
  })

  it('建立後先指定專案才傳音檔、通知處理', async () => {
    const { file, send } = setupUpload()
    await uploadAudio('tok', 't', file, vi.fn(), { projectId: 'p1' })
    expect(assignProject).toHaveBeenCalledWith('tok', 'new', 'p1')
    expect(createMeeting).toHaveBeenCalledBefore(vi.mocked(assignProject))
    expect(assignProject).toHaveBeenCalledBefore(send)
    expect(send).toHaveBeenCalledBefore(vi.mocked(completeUpload))
    expect(deleteMeeting).not.toHaveBeenCalled()
  })

  it('未指定專案不額外呼叫 API', async () => {
    const { file } = setupUpload()
    await uploadAudio('tok', 't', file, vi.fn())
    expect(assignProject).not.toHaveBeenCalled()
    expect(completeUpload).toHaveBeenCalledWith('tok', 'new')
  })

  it('指定失敗不傳音檔，僅清理本次新建的空紀錄並告知使用者', async () => {
    const { file, send } = setupUpload()
    vi.mocked(assignProject).mockRejectedValue(new Error('專案不存在'))
    await expect(uploadAudio('tok', 't', file, vi.fn(), { projectId: 'old' })).rejects.toThrow(/指定專案失敗/)
    expect(send).not.toHaveBeenCalled()
    expect(completeUpload).not.toHaveBeenCalled()
    expect(deleteMeeting).toHaveBeenCalledWith('tok', 'new')
  })

  it('無法清理空紀錄也會明確提示', async () => {
    const { file } = setupUpload()
    vi.mocked(assignProject).mockRejectedValue(new Error('專案不存在'))
    vi.mocked(deleteMeeting).mockRejectedValue(new Error('連線失敗'))
    await expect(uploadAudio('tok', 't', file, vi.fn(), { projectId: 'old' })).rejects.toThrow(/空紀錄/)
  })
})
