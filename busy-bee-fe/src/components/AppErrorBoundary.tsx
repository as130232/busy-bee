import { Component, type ReactNode } from 'react'

import { recordDiagnostic } from '../services/diagnostics'
import { DiagnosticsPanel } from './DiagnosticsPanel'

export class AppErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    recordDiagnostic('react', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <h1 role="alert" className="text-title font-semibold">無法顯示這個頁面</h1>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>重新載入</button>
        <a className="btn btn-secondary" href="/">回首頁</a>
        <DiagnosticsPanel />
      </main>
    )
  }
}
