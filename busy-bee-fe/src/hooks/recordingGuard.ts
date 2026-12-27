import { useSyncExternalStore } from 'react'

/**
 * 錄音中的全域導覽守門：切換分頁會卸載錄音頁，錄音中的片段會遺失。
 * useRecorder 錄音期間設定 active；分頁列／頂欄連結點擊時呼叫 guardNavigation 攔截並顯示提醒。
 * （BrowserRouter 沒有 useBlocker，故用模組層級 store。）
 */
let active = false
let noticeOpen = false
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((fn) => fn())
}

export function setRecordingActive(v: boolean) {
  if (active === v) return
  active = v
  if (!v) noticeOpen = false
  emit()
}

export function isRecordingActive() {
  return active
}

export function isRecordingNoticeOpen() {
  return noticeOpen
}

/** 連結 onClick 用：錄音中取消導覽並開啟提醒。 */
export function guardNavigation(e: { preventDefault: () => void }) {
  if (!active) return
  e.preventDefault()
  noticeOpen = true
  emit()
}

export function dismissRecordingNotice() {
  if (!noticeOpen) return
  noticeOpen = false
  emit()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** 是否顯示「錄音中無法切換」提醒。 */
export function useRecordingNotice() {
  return useSyncExternalStore(subscribe, isRecordingNoticeOpen)
}
