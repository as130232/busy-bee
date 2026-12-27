import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PictureInPicture2, X } from 'lucide-react'

type PiP = {
  requestWindow: (options: { width: number; height: number }) => Promise<Window>
}

/** 同一個 React tree、同一場會議，不在浮窗重新取得音訊。 */
export function LiveMiniWindow({ children }: { children: ReactNode }) {
  const pip = (window as Window & { documentPictureInPicture?: PiP }).documentPictureInPicture
  const current = useRef<Window | null>(null)
  const mounted = useRef(false)
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!target) return
    const root = target.ownerDocument.documentElement
    const sync = () => { root.className = document.documentElement.className }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [target])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      current.current?.close()
      current.current = null
    }
  }, [])

  if (typeof pip?.requestWindow !== 'function') return null

  const close = () => {
    current.current?.close()
    current.current = null
    setTarget(null)
  }

  const open = async () => {
    if (pending || current.current) return
    setPending(true)
    setError(false)
    try {
      const child = await pip.requestWindow({ width: 416, height: 600 })
      if (!mounted.current || child.closed) {
        child.close()
        return
      }
      current.current = child
      child.addEventListener('pagehide', () => {
        if (current.current !== child || !mounted.current) return
        current.current = null
        setTarget(null)
      }, { once: true })
      const doc = child.document
      doc.title = 'Busy Bee 即時會議'
      doc.documentElement.lang = 'zh-Hant'
      for (const sheet of document.querySelectorAll('style, link[rel="stylesheet"]')) {
        const copy = sheet.cloneNode(true)
        if (sheet instanceof HTMLLinkElement && copy instanceof HTMLLinkElement) copy.href = sheet.href
        doc.head.appendChild(copy)
      }
      setTarget(doc.body)
    } catch {
      if (mounted.current) {
        close()
        setError(true)
      }
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary h-9 gap-1 px-2 text-xs"
        onClick={target ? close : open}
        disabled={pending}
        aria-pressed={!!target}
      >
        <PictureInPicture2 className="size-4" />
        {target ? '收起迷你窗' : '迷你窗'}
      </button>
      {error && <span role="alert" className="text-xs text-warning">無法開啟迷你窗，請在本頁繼續。</span>}
      {target && createPortal(
        <div className="relative flex h-dvh flex-col gap-2 overflow-y-auto p-3 text-sm">
          <button type="button" className="btn btn-ghost absolute top-1 right-1 size-9 px-0" aria-label="關閉迷你窗，繼續會議" onClick={close}>
            <X className="size-4" />
          </button>
          {children}
        </div>,
        target,
      )}
    </>
  )
}
