import { afterEach, describe, expect, it, vi } from 'vitest'

import { floatTo16BitPCM, MeetTabSource, NoTabAudioError, startMixedRecorder } from './audio'

class FakeTrack {
  kind: string
  stopped = false
  private listeners: Record<string, (() => void)[]> = {}
  constructor(kind: string) {
    this.kind = kind
  }
  stop() {
    this.stopped = true
  }
  addEventListener(ev: string, cb: () => void) {
    ;(this.listeners[ev] ??= []).push(cb)
  }
  fire(ev: string) {
    this.listeners[ev]?.forEach((cb) => cb())
  }
}

class FakeStream {
  tracks: FakeTrack[]
  constructor(tracks: FakeTrack[]) {
    this.tracks = tracks
  }
  getTracks() {
    return this.tracks
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio')
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video')
  }
  removeTrack(t: FakeTrack) {
    this.tracks = this.tracks.filter((x) => x !== t)
  }
}

function mockMedia(display: FakeStream, mic: FakeStream | DOMException) {
  const md = {
    getDisplayMedia: vi.fn(async () => display),
    getUserMedia: vi.fn(async () => {
      if (!(mic instanceof FakeStream)) throw mic
      return mic
    }),
  }
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: md })
  return md
}

afterEach(() => vi.unstubAllGlobals())

describe('floatTo16BitPCM', () => {
  it('轉 16-bit 並截斷超出範圍的值', () => {
    const out = new Int16Array(floatTo16BitPCM(new Float32Array([0, 1, -1, 2, -2, 0.5])))
    expect(Array.from(out)).toEqual([0, 32767, -32768, 32767, -32768, 16384])
  })
})

describe('MeetTabSource', () => {
  it('取得分頁音訊與麥克風，停掉影像軌', async () => {
    const video = new FakeTrack('video')
    const display = new FakeStream([video, new FakeTrack('audio')])
    const mic = new FakeStream([new FakeTrack('audio')])
    mockMedia(display, mic)
    const src = new MeetTabSource()
    await src.start()
    expect(video.stopped).toBe(true)
    expect(src.remote).toBe(display)
    expect(src.local).toBe(mic)
    expect(src.micDenied).toBe(false)
  })

  it('沒勾分享分頁音訊 → NoTabAudioError，且釋放已取得的串流', async () => {
    const video = new FakeTrack('video')
    mockMedia(new FakeStream([video]), new FakeStream([new FakeTrack('audio')]))
    await expect(new MeetTabSource().start()).rejects.toBeInstanceOf(NoTabAudioError)
    expect(video.stopped).toBe(true)
  })

  it('麥克風被拒仍可進行，local 為 null', async () => {
    mockMedia(new FakeStream([new FakeTrack('audio')]), new DOMException('no', 'NotAllowedError'))
    const src = new MeetTabSource()
    await src.start()
    expect(src.local).toBeNull()
    expect(src.micDenied).toBe(true)
  })

  it('停止分享（分頁音訊軌結束）觸發 onEnded；stop 釋放全部軌', async () => {
    const tabAudio = new FakeTrack('audio')
    const micTrack = new FakeTrack('audio')
    mockMedia(new FakeStream([tabAudio]), new FakeStream([micTrack]))
    const src = new MeetTabSource()
    const ended = vi.fn()
    src.onEnded(ended)
    await src.start()
    tabAudio.fire('ended')
    expect(ended).toHaveBeenCalledTimes(1)
    src.stop()
    expect(tabAudio.stopped && micTrack.stopped).toBe(true)
  })
})

describe('單路麥克風', () => {
  it('不要求分享分頁，只有一個可釋放的麥克風串流', async () => {
    const track = new FakeTrack('audio')
    const mic = new FakeStream([track])
    const md = mockMedia(new FakeStream([]), mic)
    const source = new MeetTabSource('mic')
    await source.start()
    expect(md.getDisplayMedia).not.toHaveBeenCalled()
    expect(md.getUserMedia).toHaveBeenCalledTimes(1)
    expect(source.local).toBe(mic)
    expect(source.remote).toBeNull()
    source.stop()
    expect(track.stopped).toBe(true)
  })

  it('拒絕麥克風權限時無法開始', async () => {
    mockMedia(new FakeStream([]), new DOMException('no', 'NotAllowedError'))
    await expect(new MeetTabSource('mic').start()).rejects.toThrow('麥克風')
  })
})

it('僅即時輔助且只辨識分頁時完全不要求麥克風', async () => {
  const md = mockMedia(new FakeStream([new FakeTrack('audio')]), new FakeStream([new FakeTrack('audio')]))
  const source = new MeetTabSource('tab', false)
  await source.start()
  expect(md.getDisplayMedia).toHaveBeenCalledTimes(1)
  expect(md.getUserMedia).not.toHaveBeenCalled()
  expect(source.local).toBeNull()
  source.stop()
})

it('僅即時輔助可分別量測音量，但不會建立 MediaRecorder 或留下 AudioContext', async () => {
  const close = vi.fn()
  const createRecorder = vi.fn()
  vi.stubGlobal('MediaRecorder', class {
    static isTypeSupported = () => true
    constructor() { createRecorder() }
  })
  const samples = [0.8, 0.2, 0.7]
  vi.stubGlobal('AudioContext', class {
    close = close
    resume = async () => {}
    createMediaStreamDestination = () => ({})
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() })
    createAnalyser() {
      const peak = samples.shift()
      return { getFloatTimeDomainData: (data: Float32Array) => data.fill(peak!) }
    }
  })
  const tab = {} as MediaStream
  const mic = {} as MediaStream
  const audio = startMixedRecorder([tab, mic], null)
  expect(createRecorder).not.toHaveBeenCalled()
  expect(audio.peak()).toBeCloseTo(0.8)
  expect(audio.streamPeak(tab)).toBeCloseTo(0.2)
  expect(audio.streamPeak(mic)).toBeCloseTo(0.7)
  await audio.stop()
  expect(close).toHaveBeenCalledTimes(1)
})

describe('收音權限及解除', () => {
  it('待機不要求權限，離開頁面後才允許分頁分享將釋放所有軌道且不再要求麥克風', async () => {
    const display = new FakeStream([new FakeTrack('video'), new FakeTrack('audio')])
    const md = mockMedia(display, new FakeStream([new FakeTrack('audio')]))
    const source = new MeetTabSource()
    expect(md.getDisplayMedia).not.toHaveBeenCalled()
    const opening = source.start()
    source.stop()
    await expect(opening).rejects.toThrow('已停止收音')
    expect(display.getTracks().every((track) => track.stopped)).toBe(true)
    expect(md.getUserMedia).not.toHaveBeenCalled()
  })

  it('在麥克風權限確認前卸載時釋放稍後得到的音軌', async () => {
    const mic = new FakeTrack('audio')
    mockMedia(new FakeStream([]), new FakeStream([mic]))
    const source = new MeetTabSource('mic')
    const opening = source.start()
    source.stop()
    await expect(opening).rejects.toThrow()
    expect(mic.stopped).toBe(true)
  })

  it('拒絕分享提供可操作的中文提示', async () => {
    const md = mockMedia(new FakeStream([]), new FakeStream([]))
    md.getDisplayMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
    const source = new MeetTabSource()
    await expect(source.start()).rejects.toThrow('重新選擇分頁')
    expect(md.getUserMedia).not.toHaveBeenCalled()
  })
})

describe('桌面系統音訊', () => {
  const desktopVideo = () => Object.assign(new FakeTrack('video'), { getSettings: () => ({ displaySurface: 'monitor' }) })

  it('明確開啟時才允許選桌面，僅保留音軌，不錄製影像', async () => {
    const video = desktopVideo()
    const track = new FakeTrack('audio')
    const md = mockMedia(new FakeStream([video, track]), new FakeStream([]))
    const source = new MeetTabSource('tab', false, true)
    await source.start()
    expect(md.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ systemAudio: 'include' }))
    expect(video.stopped).toBe(true)
    expect(source.desktop).toBe(true)
    expect(source.remote?.getTracks()).toEqual([track])
    source.stop()
  })

  it('即使瀏覽器忽略預設 exclude，未授權桌面也不會採集系統音訊', async () => {
    const video = desktopVideo()
    const track = new FakeTrack('audio')
    const md = mockMedia(new FakeStream([video, track]), new FakeStream([]))
    await expect(new MeetTabSource().start()).rejects.toThrow('先允許分享桌面')
    expect(md.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ systemAudio: 'exclude' }))
    expect(video.stopped && track.stopped).toBe(true)
    expect(md.getUserMedia).not.toHaveBeenCalled()
  })

  it('桌面沒有音軌時明確建議分頁或僅麥克風，並釋放視訊軌', async () => {
    const video = desktopVideo()
    const md = mockMedia(new FakeStream([video]), new FakeStream([]))
    await expect(new MeetTabSource('tab', true, true).start()).rejects.toThrow(/不支援桌面音訊.*僅麥克風/)
    expect(video.stopped).toBe(true)
    expect(md.getUserMedia).not.toHaveBeenCalled()
  })
})
