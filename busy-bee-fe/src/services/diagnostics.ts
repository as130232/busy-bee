// 只保留目前分頁的摘要。包含拒絕原因在內的任何錯誤值都不能直接序列化。
const key = 'bb:diagnostics:v1'
export const diagnosticLimit = 20
const sources = ['error', 'unhandledrejection', 'react'] as const
const kinds = ['TypeError', 'SyntaxError', 'ReferenceError', 'RangeError', 'DOMException', 'Error', 'Unknown'] as const

interface Diagnostic {
  time: number
  version: string
  source: typeof sources[number]
  kind: typeof kinds[number]
}

// Vite 正式版入口為 index-<hash>.js，只取建置指紋，絕不保存網址。
export const buildVersion = import.meta.env.DEV
  ? 'dev'
  : /\/index-([\w-]{8})\.js$/.exec(import.meta.url)?.[1] ?? 'prod'

function classify(error: unknown): Diagnostic['kind'] {
  // 自訂 Error.name、message、stack 甚至物件的 getter 都可能包含會議資料。
  try {
    if (error instanceof TypeError) return 'TypeError'
    if (error instanceof SyntaxError) return 'SyntaxError'
    if (error instanceof ReferenceError) return 'ReferenceError'
    if (error instanceof RangeError) return 'RangeError'
    if (error instanceof DOMException) return 'DOMException'
    if (error instanceof Error) return 'Error'
  } catch {
    // Promise 可能以無法讀取原型的物件拒絕。
  }
  return 'Unknown'
}

function restore(): Diagnostic[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    if (!Array.isArray(saved)) return []
    // 只重建經過驗證的欄位，避免複製出額外資料。
    return saved.slice(0, diagnosticLimit).flatMap((entry) => {
      const { time, version, source, kind } = entry ?? {}
      if (!Number.isSafeInteger(time) || time < 0 || time > 8.64e15
        || typeof version !== 'string' || !/^(dev|prod|[\w-]{8})$/.test(version)
        || !sources.includes(source) || !kinds.includes(kind)) return []
      return [{ time, version, source, kind }]
    })
  } catch {
    return []
  }
}

let entries = restore()
const listeners = new Set<() => void>()

export function getDiagnostics(): readonly Diagnostic[] {
  return entries
}

export function subscribeDiagnostics(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function update(next: Diagnostic[]) {
  entries = next
  try {
    if (next.length) sessionStorage.setItem(key, JSON.stringify(next))
    else sessionStorage.removeItem(key)
  } catch {
    // 瀏覽器不允許儲存時，仍可在重新載入前查看記憶體裡的紀錄。
  }
  listeners.forEach((listener) => listener())
}

export function clearDiagnostics() {
  update([])
}

export function recordDiagnostic(source: Diagnostic['source'], error: unknown) {
  const entry = { time: Date.now(), version: buildVersion, source, kind: classify(error) }
  update([entry, ...entries.slice(0, diagnosticLimit - 1)])
}

export function installDiagnostics(target: Window) {
  const onError = (event: ErrorEvent) => recordDiagnostic('error', event.error)
  const onRejection = (event: PromiseRejectionEvent) => recordDiagnostic('unhandledrejection', event.reason)
  target.addEventListener('error', onError)
  target.addEventListener('unhandledrejection', onRejection)
  return () => {
    target.removeEventListener('error', onError)
    target.removeEventListener('unhandledrejection', onRejection)
  }
}
