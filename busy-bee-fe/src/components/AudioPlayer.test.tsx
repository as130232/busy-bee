import { createRef } from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getMeetingAudioURL } from '../services/api/client'
import { AudioPlayer } from './AudioPlayer'

vi.mock('../services/token', () => ({ getIdToken: vi.fn(async () => 'tok') }))
vi.mock('../services/api/client', () => ({ getMeetingAudioURL: vi.fn() }))

const getURL = vi.mocked(getMeetingAudioURL)

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  getURL.mockReset()
  getURL.mockResolvedValueOnce({ url: 'https://gcs/a?sig=1' }).mockResolvedValueOnce({ url: 'https://gcs/a?sig=2' })
})
afterEach(() => vi.useRealTimers())

describe('AudioPlayer', () => {
  it('簽名網址過期（播放出錯）→ 重新取得網址並從原位置續播', async () => {
    const ref = createRef<HTMLAudioElement>()
    render(<AudioPlayer meetingId="m1" durationSeconds={600} audioRef={ref} />)
    await waitFor(() => expect(ref.current?.getAttribute('src')).toBe('https://gcs/a?sig=1'))
    const play = vi.spyOn(ref.current!, 'play').mockResolvedValue()

    act(() => vi.advanceTimersByTime(16 * 60 * 1000)) // 超過 15 分鐘 TTL
    ref.current!.currentTime = 120
    fireEvent.play(ref.current!)
    fireEvent.error(ref.current!)

    await waitFor(() => expect(ref.current?.getAttribute('src')).toBe('https://gcs/a?sig=2'))
    fireEvent.loadedMetadata(ref.current!)
    expect(ref.current!.currentTime).toBe(120)
    expect(play).toHaveBeenCalled()
  })

  it('剛取得的網址出錯（非過期）→ 不重抓，避免無限重試', async () => {
    const ref = createRef<HTMLAudioElement>()
    render(<AudioPlayer meetingId="m1" durationSeconds={600} audioRef={ref} />)
    await waitFor(() => expect(ref.current?.getAttribute('src')).toBe('https://gcs/a?sig=1'))
    fireEvent.error(ref.current!)
    await act(() => vi.advanceTimersByTimeAsync(100))
    expect(getURL).toHaveBeenCalledTimes(1)
  })
})
