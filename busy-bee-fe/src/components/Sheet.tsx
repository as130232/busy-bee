import { type CSSProperties, type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

const panelBase =
  'sheet-panel animate-sheet-up sm:animate-fade-in fixed right-[env(safe-area-inset-right)] left-[env(safe-area-inset-left)] bottom-0 z-50 flex flex-col gap-3 rounded-t-2xl border-t border-border bg-surface p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:right-auto sm:left-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:pb-4'

/**
 * 底部彈出面板（手機）/ 置中對話框（桌機）。
 *
 * 一律透過 Portal 掛到 document.body：詳情頁包在 AppShell 帶 transform 動畫的 <main> 裡，
 * 若直接渲染，transform 祖先會成為 position:fixed 的 containing block（iOS WebKit 尤其明顯），
 * 讓 `fixed bottom-0` 相對 <main> 底部而非視窗，長頁面時面板被推到頁尾要捲動才看得到。
 * Portal 到 body 後 fixed 永遠相對視窗，點擊即彈出。
 *
 * 開啟時鎖背景捲動並支援 Esc 關閉。`className` 可附加到面板（如需可捲動內容）。
 * iOS 鍵盤彈出時不會縮小版面，貼底面板會被鍵盤蓋住，故依 visualViewport 上移並限制高度（useKeyboardInset）。
 */
export function Sheet({
  onClose,
  children,
  className = '',
}: {
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  const inset = useKeyboardInset()
  // 橫放手機也可能超過 sm 斷點，顯示鍵盤時一律取消垂直置中。
  const centered = inset ? '' : 'sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2'
  const style: CSSProperties | undefined = inset
    ? { bottom: inset.bottom, maxHeight: inset.maxHeight, paddingBottom: '1.25rem' }
    : undefined

  return createPortal(
    <>
      <div className="animate-fade-in fixed inset-0 z-40 bg-black/50" onClick={onClose} />
      <div className={`${panelBase} ${centered} ${className}`} style={style} role="dialog" aria-modal="true">
        {children}
      </div>
    </>,
    document.body,
  )
}

/** 鍵盤（或其他遮擋）佔掉的視窗底部高度；無遮擋時回傳 null。 */
function useKeyboardInset(): { bottom: number; maxHeight: number } | null {
  const [inset, setInset] = useState<{ bottom: number; maxHeight: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const hidden = window.innerHeight - vv.height
      const bottom = Math.max(0, Math.round(hidden - vv.offsetTop))
      // iOS 也會平移可視區，鍵盤仍開著時 bottom 可能已回到 0。手動縮放則保留使用者的視角。
      setInset(hidden > 1 && (vv.scale ?? 1) <= 1 ? { bottom, maxHeight: Math.round(vv.height) } : null)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return inset
}
