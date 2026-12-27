/** 切到背景時先要求目前片段，瀏覽器未必來得及在休眠前送出。 */
export function flushRecorder(recorder: MediaRecorder | null | undefined) {
  if (recorder?.state !== 'recording') return
  try {
    recorder.requestData()
  } catch {
    // 進入背景期間系統可能同時中斷錄音。
  }
}

/** 正常情況等最後的 dataavailable 再收尾。系統中斷未送 stop 時，改用已收到的片段。 */
export function stopRecorder(recorder: MediaRecorder): Promise<void> {
  if (recorder.state === 'inactive') return Promise.resolve()
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timeout)
      recorder.onstop = null
      resolve()
    }
    const timeout = setTimeout(finish, 3000)
    recorder.onstop = finish
    try {
      recorder.stop()
    } catch {
      finish()
    }
  })
}
