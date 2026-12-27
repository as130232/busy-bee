import { useEffect, useState, type MouseEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Link2, Radio, Upload, X } from 'lucide-react'

import { ImportLinkForm } from '../components/ImportLinkForm'
import { LanguageSelect } from '../components/LanguageSelect'
import { RecorderPanel } from '../components/RecorderPanel'
import { ScenarioToggle } from '../components/ScenarioToggle'
import { scenarioThemes } from '../components/scenarioTheme'
import { Sheet } from '../components/Sheet'
import { UploadZone } from '../components/UploadZone'
import { useShareImport } from '../hooks/useShareImport'
import { guardNavigation } from '../hooks/recordingGuard'
import { isLiveSupported } from '../live/audio'
import type { Language, Scenario } from '../services/api/client'

type SheetKind = null | 'upload' | 'link'

/** 首頁次要匯入動作按鈕（點擊彈出對應 Sheet）。 */
function ActionButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Upload
  label: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-11 items-center gap-2 rounded-full border border-border bg-surface/70 px-5 text-sm font-medium text-fg backdrop-blur-sm transition hover:bg-surface active:scale-[0.97]"
    >
      <Icon className="size-4 text-muted" />
      {label}
    </button>
  )
}

/** 錄音分頁：核心動作（大錄音鈕）+ 匯入捷徑（上傳 / 貼連結，彈窗）。 */
export function RecordPage() {
  const navigate = useNavigate()
  const toMeetings = () => navigate('/meetings')

  // 錄音/上傳前先選情境；預設會議。決定 AI 產出的摘要區塊模板。
  const [scenario, setScenario] = useState<Scenario>('meeting')
  // 錄音/上傳前先選語言；預設中文。決定 STT 辨識語言。
  const [language, setLanguage] = useState<Language>('zh-TW')

  // 分享/捷徑帶進來的連結（?import= 或 PWA share_target）：開啟貼連結視窗預填，使用者確認才匯入
  const sharedUrl = useShareImport()
  const [sheet, setSheet] = useState<SheetKind>(sharedUrl ? 'link' : null)

  // 由提醒推播深連結（/?record=1）進入時高亮錄音鈕，3 秒後清除 query
  const [searchParams, setSearchParams] = useSearchParams()
  const [highlight, setHighlight] = useState(false)
  useEffect(() => {
    if (searchParams.get('record') !== '1') return
    setHighlight(true)
    const timer = setTimeout(() => {
      setHighlight(false)
      setSearchParams({}, { replace: true })
    }, 3000)
    return () => clearTimeout(timer)
  }, [searchParams, setSearchParams])

  const theme = scenarioThemes[scenario]

  return (
    // 情境切換靠上、錄音鈕置中、匯入捷徑貼底（整頁一屏，不需捲動）
    <div className="relative isolate flex h-full flex-1 flex-col">
      {/* 隨情境變色的背景暈染（大範圍柔光）。用放射漸層而非 blur 濾鏡：
          iOS Safari 繪製大面積 blur 時偶爾會出現黑色方塊（錄音中每秒重繪時特別明顯） */}
      <span
        aria-hidden
        className={`pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[36rem] -translate-x-1/2 -translate-y-1/2 bg-radial ${theme.tint} to-transparent to-60% opacity-70`}
      />

      <div className="flex flex-wrap items-center justify-center gap-2 pt-3">
        <ScenarioToggle value={scenario} onChange={setScenario} />
        <LanguageSelect value={language} onChange={setLanguage} />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center">
        <RecorderPanel
          onUploaded={toMeetings}
          highlight={highlight}
          scenario={scenario}
          language={language}
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 pb-3">
        <ActionButton icon={Upload} label="上傳" onClick={() => setSheet('upload')} />
        <ActionButton icon={Link2} label="連結" onClick={() => setSheet('link')} />
        {isLiveSupported() && (
          <ActionButton
            icon={Radio}
            label="即時會議"
            onClick={(event) => {
              guardNavigation(event)
              if (!event.defaultPrevented) navigate('/live', { state: { language, scenario } })
            }}
          />
        )}
      </div>

      {sheet === 'upload' && (
        <Sheet onClose={() => setSheet(null)}>
          <SheetHeader title="上傳音訊檔" onClose={() => setSheet(null)} />
          <UploadZone onUploaded={toMeetings} scenario={scenario} language={language} />
        </Sheet>
      )}
      {sheet === 'link' && (
        <Sheet onClose={() => setSheet(null)}>
          <SheetHeader title="貼連結匯入" onClose={() => setSheet(null)} />
          <ImportLinkForm
            onImported={toMeetings}
            scenario={scenario}
            language={language}
            initialUrl={sharedUrl}
          />
        </Sheet>
      )}
    </div>
  )
}

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="m-0 text-base font-semibold">{title}</h2>
      <button type="button" className="btn btn-ghost size-9 px-0" aria-label="關閉" onClick={onClose}>
        <X className="size-4" />
      </button>
    </div>
  )
}
