import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { installDiagnostics } from './services/diagnostics'

const cleanup = installDiagnostics(window)
import.meta.hot?.dispose(cleanup)

createRoot(document.getElementById('root')!, {
  // 由 AppErrorBoundary 只記安全摘要，避免 React 預設把攔下的完整錯誤輸出到 console。
  onCaughtError: () => {},
}).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
