import { useCallback, useEffect, useRef, useState } from 'react'

import { listMeetings, type Meeting } from '../services/api/client'
import { getIdToken } from '../services/token'
import { useMeetingStatusSocket } from './useMeetingStatusSocket'

/** 共用會議列表資料：載入 + 搜尋防抖 + WebSocket 即時狀態更新。 */
export function useMeetings(search = '') {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [error, setError] = useState<string | null>(null)

  // 每次載入遞增序號，只採用最新一次的回應（避免快速輸入時舊搜尋結果較晚回來蓋掉新結果）
  const seqRef = useRef(0)
  const load = useCallback(async (keyword: string) => {
    const seq = ++seqRef.current
    try {
      const { meetings } = await listMeetings(await getIdToken(), keyword)
      if (seq !== seqRef.current) return
      setMeetings(meetings)
      setError(null)
    } catch (e) {
      if (seq !== seqRef.current) return
      setError(e instanceof Error ? e.message : '會議列表載入失敗')
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => void load(search), search ? 300 : 0) // 搜尋防抖
    return () => clearTimeout(timer)
  }, [search, load])

  useMeetingStatusSocket((e) => {
    // 處理完成時標題（AI 命名）、摘要、標籤都變了 → 重抓；其他階段只更新狀態即可
    if (e.status === 'completed') {
      void load(search)
      return
    }
    setMeetings((prev) =>
      prev.map((m) =>
        m.id === e.meetingId
          ? { ...m, status: e.status as Meeting['status'], errorMessage: e.errorMessage }
          : m,
      ),
    )
  }, () => void load(search)) // 閒置斷線後回來：重載補上漏掉的狀態

  return { meetings, error, reload: () => void load(search) }
}
