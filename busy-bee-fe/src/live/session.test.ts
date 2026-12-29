import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TranscriberOptions } from './transcriber'
import { LiveSession, formatTranscript, type SessionDeps } from './session'

class FakeTranscriber {
  started = false
  stopped = false
  reconnects = 0
  pushed: ArrayBuffer[] = []
  opts: TranscriberOptions
  constructor(opts: TranscriberOptions) {
    this.opts = opts
  }
  async start() {
    this.started = true
    this.opts.onState('open')
  }
  push(f: ArrayBuffer) {
    this.pushed.push(f)
  }
  async reconnect() {
    this.reconnects++
  }
  stop() {
    this.stopped = true
    this.opts.onState('stopped')
  }
}

function setup(over: Partial<SessionDeps> = {}) {
  const transcribers: FakeTranscriber[] = []
  const pcmStreams: unknown[] = []
  const chunks: Blob[] = []
  let endedCb: (() => void) | undefined
  let micEndedCb: (() => void) | undefined
  const newMic = { id: 'mic2' } as unknown as MediaStream
  const source = {
    remote: { id: 'tab' } as unknown as MediaStream,
    local: { id: 'mic' } as unknown as MediaStream,
    micDenied: false,
    start: vi.fn(async () => {}),
    onEnded: (cb: () => void) => (endedCb = cb),
    onLocalEnded: (cb: () => void) => (micEndedCb = cb),
    reconnectMic: vi.fn(async () => newMic),
    stop: vi.fn(),
  }
  let onChunk: ((b: Blob) => void) | undefined
  const audio = { peak: 0.1 }
  const recorder = {
    mimeType: 'audio/webm;codecs=opus',
    interrupted: vi.fn(() => false),
    flush: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(async () => onChunk?.(new Blob(['tail']))),
    peak: vi.fn(() => audio.peak),
    streamPeak: vi.fn((s: MediaStream) => s.id === 'mic' ? 0.2 : 0.7),
    contextState: () => 'running',
    addStream: vi.fn(),
  }
  const api = {
    deleteMeeting: vi.fn(async () => {}),
    startLiveMeeting: vi.fn(async () => ({ meeting: { id: 'm1', title: '週會' } })),
    getLiveToken: vi.fn(async () => ({ accessToken: 'jwt', expiresIn: 30, model: 'nova-3', language: 'zh-TW', keyterms: [], usage: { usedMinutes: 0, limitMinutes: 3000, overLimit: false } })),
    sendLiveHeartbeat: vi.fn(async () => ({ usage: { usedMinutes: 5, limitMinutes: 3000, overLimit: false } })),
    updateLiveNotes: vi.fn(async () => ({ notes: { current: '新', points: ['重點'] } })),
    askLive: vi.fn(async () => ({ answer: '答', sources: [{ type: 'transcript' as const, label: '14:03' }] })),
    finishLive: vi.fn(async () => ({ meeting: { id: 'm1' }, upload: { url: 'https://u', headers: { 'Content-Type': 'audio/webm' } } })),
    completeUpload: vi.fn(async () => ({ meeting: { id: 'm1' } })),
    addMeetingContextText: vi.fn(async () => ({ context: { id: 'c1', title: '筆記', source: 'text', chars: 2, createdAt: '' } })),
    addMeetingContextFile: vi.fn(async () => ({ context: { id: 'c2', title: 'a.pdf', source: 'file', chars: 9, createdAt: '' } })),
  }
  const store = {
    begin: vi.fn(async () => {}),
    saveNotes: vi.fn(async () => {}),
    appendChunk: vi.fn(async (_id: string, b: Blob) => {
      chunks.push(b)
    }),
    getRecording: vi.fn(async () => null),
    remove: vi.fn(async () => {}),
    list: vi.fn(async () => []),
  }
  const upload = vi.fn(async (_u: string, _h: Record<string, string>, _b: Blob, p: (n: number) => void) => p(100))
  const assist = vi.fn(async () => 'AI 回覆')
  const startRecorder: SessionDeps['startRecorder'] = vi.fn((streams, cb) => {
    onChunk = cb ?? undefined
    cb?.(new Blob(['head']))
    return recorder
  })
  const deps: SessionDeps = {
    ownerId: 'a',
    assist,
    getIdToken: async () => 'id',
    api: api as unknown as SessionDeps['api'],
    createSource: () => source,
    startPcm: vi.fn(async (stream: MediaStream, _rate: number, onFrame: (f: ArrayBuffer) => void) => {
      pcmStreams.push(stream)
      onFrame(new ArrayBuffer(4))
      return { stop: vi.fn(), contextState: () => 'running' }
    }),
    startRecorder,
    createTranscriber: (opts) => {
      const t = new FakeTranscriber(opts)
      transcribers.push(t)
      return t
    },
    store,
    upload,
    ...over,
  }
  const session = new LiveSession(deps)
  return { session, api, store, upload, transcribers, pcmStreams, source, recorder, audio, chunks, ended: () => endedCb?.(), micEnded: () => micEndedCb?.(), newMic, assist, startRecorder, emit: (data: string) => onChunk?.(new Blob([data])) }
}

const startInput = { title: '週會', scenario: 'meeting' as const, language: 'zh-TW' as const, micTranscription: false, contexts: [] }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 15, 14, 3, 0))
})
afterEach(() => vi.useRealTimers())

describe('LiveSession', () => {
  it('即時輔助模式不建立錄音或本機備份，結束時只刪除會議，失敗可重試', async () => {
    const { session, startRecorder, store, api, upload, transcribers, recorder } = setup()
    await session.start({ ...startInput, temporary: true })
    session.flushAudio()
    session.resumeAudio()
    expect(recorder.flush).not.toHaveBeenCalled()
    expect(api.startLiveMeeting).toHaveBeenCalledWith('id', expect.objectContaining({ temporary: true }))
    expect(startRecorder).toHaveBeenCalledWith(expect.any(Array), null)
    transcribers[0].opts.onFinal('內容')
    session.mark()
    await session.ask('問題')
    await session.updateNotesNow()
    api.deleteMeeting.mockRejectedValueOnce(new Error())
    await session.finish()
    expect(session.getState().phase).toBe('error')
    await session.retryUpload()
    expect(api.deleteMeeting).toHaveBeenCalledTimes(2)
    expect(api.deleteMeeting).toHaveBeenCalledWith('id', 'm1')
    expect(api.finishLive).not.toHaveBeenCalled()
    expect(api.completeUpload).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    Object.values(store).forEach((fn) => expect(fn).not.toHaveBeenCalled())
    expect(session.getState()).toMatchObject({ phase: 'done', meetingId: null, lines: [], qa: [] })
  })

  it('排程不得使用僅即時輔助，避免刪除原始紀錄', async () => {
    const { session, source, api } = setup()
    await session.start({ ...startInput, temporary: true, scheduledMeetingId: 'm0' })
    expect(session.getState().error).toContain('排程')
    expect(source.start).not.toHaveBeenCalled()
    expect(api.deleteMeeting).not.toHaveBeenCalled()
  })

  it('單路麥克風僅錄製、辨識與計時一次，現場發言不視為本人', async () => {
    const { session, source, startRecorder, pcmStreams, api, transcribers } = setup()
    await session.start({ ...startInput, mode: 'mic', projectId: 'p1' })
    expect(api.startLiveMeeting).toHaveBeenCalledWith('id', expect.objectContaining({ projectId: 'p1' }))
    expect(startRecorder).toHaveBeenCalledWith([source.local], expect.any(Function))
    expect(pcmStreams).toEqual([source.local])
    expect(session.getState()).toMatchObject({ remoteState: 'off', localState: 'open' })
    transcribers[0].opts.onFinal('現場發言')
    await session.ask('剛剛說了什麼')
    expect(api.askLive).toHaveBeenCalledWith('id', 'm1', expect.objectContaining({ transcript: '[14:03] 現場: 現場發言' }))
    await vi.advanceTimersByTimeAsync(300_000)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledWith('id', 'm1', 300)
  })

  it('分頁與麥克風分別量測，雙路僅算一份用量', async () => {
    const { session, api } = setup()
    await session.start({ ...startInput, micTranscription: true })
    expect(session.level('remote')).toBe(0.7)
    expect(session.level('local')).toBe(0.2)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledWith('id', 'm1', 300)
  })

  it('標記時間及最近原句隨筆記保存，AI 建議與標記都不傳入手動問答歷史', async () => {
    const { session, store, transcribers, api, assist } = setup()
    await session.start(startInput)
    transcribers[0].opts.onFinal('議程')
    vi.advanceTimersByTime(65000)
    session.mark()
    const mark = expect.objectContaining({ question: '使用者標記 · 1:05', answer: '最近一句「議程」' })
    expect(store.saveNotes).toHaveBeenCalledWith('m1', expect.objectContaining({ qa: [mark] }))
    session.suggest('closing')
    await vi.advanceTimersByTimeAsync(1)
    expect(assist).toHaveBeenCalledWith('m1', 'closing', '[14:03] 對方: 議程')
    expect(session.getState().suggestion?.text).toBe('AI 回覆')
    await session.ask('議程？')
    expect(api.askLive).toHaveBeenCalledWith('id', 'm1', expect.objectContaining({ history: [] }))
    await session.finish()
    expect(api.finishLive).toHaveBeenCalledWith('id', 'm1', expect.objectContaining({ qa: [mark, expect.objectContaining({ question: '議程？' })] }))
  })

  it('怎麼回照目前辨識語言帶回覆語言；會議中切換語言會重連並用新語言取金鑰', async () => {
    const { session, transcribers, assist, api } = setup()
    await session.start(startInput)
    const t = transcribers[0]
    t.opts.onFinal('Hello')
    session.suggest('reply')
    await vi.advanceTimersByTimeAsync(1)
    expect(assist).toHaveBeenLastCalledWith('m1', 'reply', '[14:03] 對方: Hello', { replyLang: 'zh' })
    await session.setLanguage('en-US')
    expect(session.getState().language).toBe('en-US')
    expect(t.reconnects).toBe(1)
    await t.opts.getToken()
    expect(api.getLiveToken).toHaveBeenLastCalledWith('id', 'm1', 'en-US')
    await vi.advanceTimersByTimeAsync(2500)
    session.suggest('reply', 'stall')
    await vi.advanceTimersByTimeAsync(1)
    expect(assist).toHaveBeenLastCalledWith('m1', 'reply', '[14:03] 對方: Hello', { replyLang: 'en', tone: 'stall' })
    await session.setLanguage('en-US')
    expect(t.reconnects).toBe(1)
  })

  it('雙語字幕只翻譯啟用後定稿的句子，且不存入會議', async () => {
    const { session, transcribers, assist, api } = setup()
    await session.start(startInput)
    const t = transcribers[0].opts
    t.onFinal('之前')
    session.setTranslation('translate-en')
    t.onInterim('暫存')
    t.onGap(5)
    t.onFinal('確認')
    await vi.advanceTimersByTimeAsync(3000)
    expect(assist).toHaveBeenCalledExactlyOnceWith('m1', 'translate-en', '確認')
    expect(session.getState().translations).toEqual({ 3: 'AI 回覆' })
    t.onFinal('待翻譯')
    await session.finish()
    await vi.advanceTimersByTimeAsync(3000)
    expect(assist).toHaveBeenCalledTimes(1)
    expect(api.finishLive).toHaveBeenCalledWith('id', 'm1', { qa: [], notes: { current: '', points: [] } })
  })

  it('開始：建立紀錄、本機備份、只即時辨識分頁（省錢版）', async () => {
    const { session, api, store, transcribers, pcmStreams } = setup()
    await session.start(startInput)
    expect(api.startLiveMeeting).toHaveBeenCalledWith('id', expect.objectContaining({ title: '週會', contentType: 'audio/webm' }))
    expect(api.startLiveMeeting.mock.calls[0][1]).not.toHaveProperty('temporary')
    expect(store.begin).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'a', meetingId: 'm1', mimeType: 'audio/webm;codecs=opus' }))
    expect(transcribers).toHaveLength(1)
    expect(pcmStreams).toEqual([{ id: 'tab' }])
    expect(transcribers[0].pushed).toHaveLength(1)
    expect(session.getState().phase).toBe('live')
    expect(session.getState().remoteState).toBe('open')
    expect(session.getState().localState).toBe('off')
  })

  it('開麥克風辨識時兩路都辨識，逐字稿標示對方 / 我', async () => {
    const { session, transcribers } = setup()
    await session.start({ ...startInput, micTranscription: true })
    expect(transcribers).toHaveLength(2)
    transcribers[0].opts.onFinal('上線時間是週三')
    transcribers[1].opts.onFinal('了解')
    const lines = session.getState().lines
    expect(lines.map((l) => [l.who, l.text])).toEqual([
      ['remote', '上線時間是週三'],
      ['local', '了解'],
    ])
    expect(formatTranscript(lines)).toBe('[14:03] 對方: 上線時間是週三\n[14:03] 我: 了解')
  })

  it('斷線缺漏插入提示列', async () => {
    const { session, transcribers } = setup()
    await session.start(startInput)
    transcribers[0].opts.onGap(12)
    expect(session.getState().lines.at(-1)).toMatchObject({ gap: true, text: '（斷線 12 秒，正式版會補上）' })
  })

  it('更新重點只送上次之後的新內容，成功後前進游標', async () => {
    const { session, api, transcribers } = setup()
    await session.start(startInput)
    transcribers[0].opts.onFinal('第一句')
    await session.updateNotesNow()
    expect(api.updateLiveNotes).toHaveBeenLastCalledWith('id', 'm1', { current: '', points: [] }, '[14:03] 對方: 第一句')
    expect(session.getState().notes).toEqual({ current: '新', points: ['重點'] })
    transcribers[0].opts.onFinal('第二句')
    vi.advanceTimersByTime(15_000)
    await session.updateNotesNow()
    expect(api.updateLiveNotes).toHaveBeenLastCalledWith('id', 'm1', { current: '新', points: ['重點'] }, '[14:03] 對方: 第二句')
  })

  it('更新重點失敗保留舊重點並顯示錯誤', async () => {
    const { session, api, transcribers } = setup()
    api.updateLiveNotes.mockRejectedValueOnce(new Error('boom'))
    await session.start(startInput)
    transcribers[0].opts.onFinal('x')
    await session.updateNotesNow()
    expect(session.getState().notes).toEqual({ current: '', points: [] })
    expect(session.getState().notesError).toBeTruthy()
  })

  it('提問帶完整逐字稿與先前問答，結果加入紀錄', async () => {
    const { session, api, transcribers } = setup()
    await session.start(startInput)
    transcribers[0].opts.onFinal('10/22 上線')
    await session.ask('  上線日期？ ')
    expect(api.askLive).toHaveBeenCalledWith('id', 'm1', { question: '上線日期？', transcript: '[14:03] 對方: 10/22 上線', history: [] })
    expect(session.getState().qa).toMatchObject([{ question: '上線日期？', answer: '答' }])
    await session.ask('   ')
    expect(api.askLive).toHaveBeenCalledTimes(1)
  })

  it('心跳回報超過額度 → 停止即時辨識，錄音照常', async () => {
    const { session, api, transcribers } = setup()
    api.sendLiveHeartbeat.mockResolvedValueOnce({ usage: { usedMinutes: 3000, limitMinutes: 3000, overLimit: true } })
    await session.start(startInput)
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledWith('id', 'm1', 300)
    expect(transcribers[0].stopped).toBe(true)
    expect(session.getState().liveDisabled).toBe(true)
    expect(session.getState().phase).toBe('live')
  })

  it('會前資料在背景上傳，完成後重開辨識套用術語', async () => {
    const { session, api, transcribers } = setup()
    await session.start({ ...startInput, contexts: [{ title: '筆記', text: '內容' }, new File(['%PDF'], 'a.pdf')] })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.addMeetingContextText).toHaveBeenCalledWith('id', 'm1', { title: '筆記', text: '內容' })
    expect(api.addMeetingContextFile).toHaveBeenCalledTimes(1)
    expect(session.getState().contexts.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(transcribers[0].reconnects).toBe(1)
  })

  it('結束：停辨識與錄音、存筆記、上傳完整錄音、清本機備份', async () => {
    const { session, api, store, upload, transcribers, source } = setup()
    await session.start(startInput)
    transcribers[0].opts.onFinal('x')
    await session.ask('q')
    await session.finish()
    expect(transcribers[0].stopped).toBe(true)
    expect(source.stop).toHaveBeenCalled()
    expect(api.finishLive).toHaveBeenCalledWith('id', 'm1', { notes: { current: '', points: [] }, qa: [expect.objectContaining({ question: 'q' })] })
    const blob = upload.mock.calls[0][2] as Blob
    expect(await blob.text()).toBe('headtail')
    expect(api.completeUpload).toHaveBeenCalledWith('id', 'm1')
    expect(store.remove).toHaveBeenCalledWith('m1')
    expect(session.getState().phase).toBe('done')
  })

  it('上傳失敗保留本機備份，可重試', async () => {
    const { session, store, upload, api } = setup()
    upload.mockRejectedValueOnce(new Error('上傳失敗'))
    await session.start(startInput)
    await session.finish()
    expect(session.getState().phase).toBe('error')
    expect(store.remove).not.toHaveBeenCalled()
    await session.retryUpload()
    expect(api.finishLive).toHaveBeenCalledTimes(2)
    expect(session.getState().phase).toBe('done')
    expect(store.remove).toHaveBeenCalledWith('m1')
  })

  it('慢速備份仍照錄音順序寫入，等待最後一段寫完才刪除', async () => {
    const { session, store, emit, upload } = setup()
    let ready!: () => void
    store.begin.mockReturnValueOnce(new Promise<void>((resolve) => { ready = resolve }))
    let finishFirst!: () => void
    store.appendChunk.mockReturnValueOnce(new Promise<void>((resolve) => { finishFirst = resolve }))
    await session.start(startInput)
    emit('middle')
    const finish = session.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.appendChunk).not.toHaveBeenCalled()
    ready()
    await vi.advanceTimersByTimeAsync(0)
    expect(store.appendChunk).toHaveBeenCalledTimes(1)
    expect(store.remove).not.toHaveBeenCalled()
    finishFirst()
    await finish
    const stored = new Blob(store.appendChunk.mock.calls.map(([, blob]) => blob))
    expect(await stored.text()).toBe('headmiddletail')
    expect(await upload.mock.calls[0][2].text()).toBe('headmiddletail')
    expect(store.remove).toHaveBeenCalledOnce()
  })

  it('系統未送出任何音訊時不上傳空檔，也不刪除已有的筆記備份', async () => {
    const { session, recorder, store, api, upload } = setup({ startRecorder: () => recorder })
    await session.start(startInput)
    await session.finish()
    expect(session.getState()).toMatchObject({ phase: 'error', recordingEmpty: true })
    await session.retryUpload()
    expect(api.finishLive).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(store.remove).not.toHaveBeenCalled()
  })

  it('備份尚未建立便遇到上傳失敗時，不提示錄音已安全儲存', async () => {
    const { session, store, upload } = setup()
    let ready!: () => void
    store.begin.mockReturnValueOnce(new Promise<void>((resolve) => { ready = resolve }))
    upload.mockRejectedValueOnce(new Error('offline'))
    await session.start(startInput)
    session.mark()
    expect(store.saveNotes).not.toHaveBeenCalled()
    await session.finish()
    expect(session.getState()).toMatchObject({ phase: 'error', backupFailed: true })
    ready()
    await session.retryUpload()
    expect(store.saveNotes).toHaveBeenCalledOnce()
    expect(session.getState().phase).toBe('done')
  })

  it('寫入中斷時不拼接不連續的錄音，記憶體仍保有完整上傳檔案', async () => {
    const { session, store, emit, chunks, upload } = setup()
    await session.start(startInput)
    await vi.advanceTimersByTimeAsync(0)
    store.appendChunk.mockRejectedValueOnce(new Error('quota'))
    emit('middle')
    emit('after')
    await session.finish()
    expect(await new Blob(chunks).text()).toBe('head')
    expect(session.getState().backupFailed).toBe(true)
    expect(await upload.mock.calls[0][2].text()).toBe('headmiddleaftertail')
  })

  it('回前景重啟音訊並檢查混音器及麥克風是否被系統停止', async () => {
    const { session, recorder, source } = setup()
    await session.start({ ...startInput, mode: 'mic' })
    session.flushAudio()
    expect(recorder.flush).toHaveBeenCalledOnce()
    recorder.interrupted.mockReturnValue(true)
    Object.assign(source.local, { getAudioTracks: () => [{ readyState: 'ended' }] })
    session.resumeAudio()
    expect(recorder.resume).toHaveBeenCalledOnce()
    expect(session.getState()).toMatchObject({ recordingInterrupted: true, micEnded: true })
    await session.finish()
    expect(session.getState().phase).toBe('done')
  })

  it('本機備份失敗不中斷錄音，只標記警告', async () => {
    const { session } = setup({
      store: {
        begin: vi.fn(async () => Promise.reject(new Error('quota'))),
        saveNotes: vi.fn(async () => {}),
        appendChunk: vi.fn(async () => Promise.reject(new Error('quota'))),
        getRecording: vi.fn(async () => null),
        remove: vi.fn(async () => {}),
        list: vi.fn(async () => []),
      },
    })
    await session.start(startInput)
    await vi.advanceTimersByTimeAsync(0)
    expect(session.getState().phase).toBe('live')
    expect(session.getState().backupFailed).toBe(true)
  })

  it('來源結束（停止分享）時通知頁面', async () => {
    const { session, ended } = setup()
    await session.start(startInput)
    ended()
    expect(session.getState().sourceEnded).toBe(true)
  })

  it('持續收不到聲音時提醒並回報一次診斷，有聲音後解除提醒', async () => {
    const { session, api, audio } = setup()
    audio.peak = 0
    await session.start(startInput)
    await vi.advanceTimersByTimeAsync(14_000)
    expect(session.getState().noAudio).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(session.getState().noAudio).toBe(true)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledTimes(1)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledWith(
      'id',
      'm1',
      expect.any(Number),
      expect.objectContaining({ reason: 'no_audio', recorderCtx: 'running', pcmCtx: 'running', pcmFrames: 1 }),
    )

    audio.peak = 0.2
    await vi.advanceTimersByTimeAsync(1_000)
    expect(session.getState().noAudio).toBe(false)

    audio.peak = 0
    await vi.advanceTimersByTimeAsync(20_000)
    expect(session.getState().noAudio).toBe(true)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledTimes(1) // 診斷只回報一次
  })

  it('有聲音時不提醒', async () => {
    const { session, api, audio } = setup()
    audio.peak = 0.05
    await session.start(startInput)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(session.getState().noAudio).toBe(false)
    expect(api.sendLiveHeartbeat).not.toHaveBeenCalled()
  })

  it('開始前取音訊失敗 → 不建立紀錄', async () => {
    const { session, api, source } = setup()
    source.start.mockRejectedValueOnce(new Error('沒有取得分頁音訊'))
    await session.start(startInput)
    expect(api.startLiveMeeting).not.toHaveBeenCalled()
    expect(session.getState()).toMatchObject({ phase: 'idle', error: '沒有取得分頁音訊' })
  })

  it('麥克風中斷：提醒並立即回報 mic_ended 診斷（只報一次）', async () => {
    const { session, api, micEnded } = setup()
    await session.start(startInput)
    micEnded()
    await vi.advanceTimersByTimeAsync(0)
    expect(session.getState().micEnded).toBe(true)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledTimes(1)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledWith('id', 'm1', expect.any(Number), expect.objectContaining({ reason: 'mic_ended' }))
    micEnded()
    await vi.advanceTimersByTimeAsync(0)
    expect(api.sendLiveHeartbeat).toHaveBeenCalledTimes(1)
  })

  it('重新連接麥克風：接回錄音並換掉麥克風辨識', async () => {
    const { session, source, recorder, transcribers, pcmStreams, micEnded, newMic } = setup()
    await session.start({ ...startInput, micTranscription: true })
    expect(transcribers).toHaveLength(2)
    micEnded()
    await session.reconnectMic()
    expect(source.reconnectMic).toHaveBeenCalled()
    expect(recorder.addStream).toHaveBeenCalledWith(newMic)
    expect(transcribers[1].stopped).toBe(true)
    expect(transcribers).toHaveLength(3)
    expect(pcmStreams.at(-1)).toBe(newMic)
    expect(session.getState()).toMatchObject({ micEnded: false, micReconnecting: false, micError: null })
  })

  it('重新連接失敗：保留提醒並顯示錯誤', async () => {
    const { session, source, micEnded } = setup()
    source.reconnectMic.mockRejectedValueOnce(new Error('找不到麥克風'))
    await session.start(startInput)
    micEnded()
    await session.reconnectMic()
    expect(session.getState()).toMatchObject({ micEnded: true, micError: '找不到麥克風', micReconnecting: false })
  })
})

it('等待 PCM 擷取啟動時卸載，取消等待且不會啟動識別或殘留計時器', async () => {
  let signal!: AbortSignal
  const { session, source, transcribers } = setup({
    startPcm: async (_, _rate, _onFrame, abort) => {
      signal = abort
      return new Promise((_resolve, reject) => abort.addEventListener('abort', () => reject(new Error())))
    },
  })
  const pending = session.start(startInput)
  await vi.advanceTimersByTimeAsync(0)
  expect(signal.aborted).toBe(false)
  session.dispose()
  await pending
  expect(signal.aborted).toBe(true)
  expect(source.stop).toHaveBeenCalled()
  expect(transcribers[0].started).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})
