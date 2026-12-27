import { Outlet, useLocation } from 'react-router-dom'

import { dismissRecordingNotice, useRecordingNotice } from '../hooks/recordingGuard'
import { LiveRecoveryPrompt } from './LiveRecoveryPrompt'
import { Sheet } from './Sheet'
import { TabBar } from './TabBar'
import { TopBar } from './TopBar'

/** 主分頁版面：頂欄 + 內容（Outlet）+ 底部分頁導覽。 */
export function TabLayout() {
  const location = useLocation()
  const recordingNotice = useRecordingNotice()
  return (
    // 三段固定版面：頂欄 / 內容（flex-1 可捲）/ 底部分頁；內容精確填滿中間，錄音頁不需捲動。
    // 用 fixed inset-0 而非 h-dvh：iOS 主畫面 App（black-translucent 狀態列）剛開啟時 100dvh 會少算
    // 狀態列高度，底部分頁浮在半空，要捲動一下才恢復；fixed 直接貼齊螢幕四邊，不受此影響。
    <div className="fixed inset-y-0 right-[env(safe-area-inset-right)] left-[env(safe-area-inset-left)] flex flex-col">
      <TopBar />
      {/* key 綁路徑：切分頁時重播進場動畫並重新載入該頁資料 */}
      {/* overflow-x-hidden：釘住橫向，避免錄音頁裝飾光暈溢出造成整頁可左右滑 */}
      <main key={location.pathname} className="flex-1 overflow-x-hidden overflow-y-auto">
        <div className="animate-fade-in-up mx-auto flex min-h-full max-w-xl flex-col gap-6 px-4 py-6">
          <Outlet />
        </div>
      </main>
      <TabBar />
      <LiveRecoveryPrompt />
      {recordingNotice && (
        <Sheet onClose={dismissRecordingNotice}>
          <h2 className="m-0 text-base font-semibold">錄音進行中</h2>
          <p className="m-0 text-sm leading-6 text-muted">切換頁面會中斷錄音。請先按「結束」上傳，或捨棄後再切換。</p>
          <button type="button" className="btn btn-primary h-10 w-full" onClick={dismissRecordingNotice}>
            繼續錄音
          </button>
        </Sheet>
      )}
    </div>
  )
}
