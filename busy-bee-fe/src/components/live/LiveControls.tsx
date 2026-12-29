import { useEffect, useState } from 'react'
import { Bookmark, Languages, LoaderCircle, Sparkles } from 'lucide-react'

import { splitReply, suggestionLabels, toneLabels, type AssistantState, type CaptionDisplay, type Suggestion, type Tone, type Translation } from '../../live/assistant'
import { isMark, type LiveSession, type SessionState, type Who } from '../../live/session'

export function AudioLevels({ state, session }: { state: SessionState; session: LiveSession }) {
  const [levels, setLevels] = useState({ remote: 0, local: 0 })
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return
      const remote = session.level('remote')
      const local = session.level('local')
      setLevels((prev) => prev.remote === remote && prev.local === local ? prev : { remote, local })
    }, 180)
    return () => clearInterval(timer)
  }, [session])

  function meter(who: Who, label: string, muted: boolean) {
    // 使用 dBFS，讓細微人聲也有明顯變化。-60 dB 至 0 dB。
    const value = muted ? 0 : Math.min(100, Math.max(0, Math.round(100 + (100 / 60) * 20 * Math.log10(levels[who]))))
    return (
      <span className="inline-flex items-center gap-1">
        {label}
        <span role="meter" aria-label={label + '音量'} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}
          className="h-1.5 w-12 overflow-hidden rounded-full bg-border">
          <span className="block h-full rounded-full bg-success" style={{ width: value + '%' }} />
        </span>
      </span>
    )
  }

  return (
    <span className="inline-flex gap-2 text-xs text-muted">
      {state.mode === 'tab' && meter('remote', state.desktop ? '桌面' : '分頁', state.sourceEnded)}
      {!(state.temporary && state.mode === 'tab' && state.localState === 'off') &&
        meter('local', '麥克風', state.micEnded || state.micDenied)}
    </span>
  )
}

export function TranslationSelect({ state, session, display, onChange }: {
  state: SessionState
  session: LiveSession
  display: CaptionDisplay
  onChange: (value: CaptionDisplay) => void
}) {
  const sttLanguage = state.language === 'en-US' ? 'en-US' : 'zh-TW'
  const changeLanguage = (language: 'zh-TW' | 'en-US') => {
    void session.setLanguage(language)
    if (state.translation) session.setTranslation(language === 'en-US' ? 'translate-zh' : 'translate-en')
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <select
        className="h-9 rounded-lg border border-border bg-surface px-1 text-fg"
        aria-label="辨識語言"
        title="對方改講另一種語言時切換，既有字幕保留"
        value={sttLanguage}
        onChange={(e) => changeLanguage(e.target.value as 'zh-TW' | 'en-US')}
      >
        <option value="zh-TW">辨識中文</option>
        <option value="en-US">辨識英文</option>
      </select>
      <label className="flex items-center gap-1">
        <Languages className="size-4" />
        <select
          className="h-9 rounded-lg border border-border bg-surface px-1 text-fg"
          aria-label="字幕顯示方式"
          value={display}
          onChange={(e) => onChange(e.target.value as CaptionDisplay)}
        >
          <option value="original">原文</option>
          <option value="bilingual">雙語</option>
          <option value="translated">僅翻譯</option>
        </select>
      </label>
      {state.translation && (
        <select
          className="h-9 rounded-lg border border-border bg-surface px-1 text-fg"
          aria-label="翻譯語言"
          value={state.translation}
          onChange={(e) => session.setTranslation(e.target.value as Translation)}
        >
          <option value="translate-zh">繁中</option>
          <option value="translate-en">英文</option>
        </select>
      )}
      {state.translation && (state.translationError
        ? <span role="status" className="text-warning">{state.translationError}</span>
        : <span>AI 僅翻譯新確認的字幕</span>)}
    </div>
  )
}

export function MarkButton({ state, session }: { state: SessionState; session: LiveSession }) {
  const latest = state.qa.findLast(isMark)
  return (
    <button
      type="button"
      className="btn btn-secondary h-9 gap-1 px-2 text-xs"
      onClick={() => session.mark()}
      title={state.temporary ? '標記時間及最近一句，結束後清除' : '在會議中筆記保存時間與最近一句'}
    >
      <Bookmark className="size-4" />
      標記重點
      <span aria-live="polite" className="text-accent-fg tabular-nums">{latest?.question.split(' · ')[1]}</span>
    </button>
  )
}

export function SuggestionButtons({ busy, onSuggest }: { busy: boolean; onSuggest: (mode: Suggestion, tone?: Tone) => void }) {
  const button = 'btn h-8 gap-1 bg-accent/10 px-2 text-xs text-accent-fg hover:bg-accent/20'
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label="怎麼回" className="flex flex-wrap items-center gap-1">
        <button type="button" className={button} disabled={busy} onClick={() => onSuggest('reply')}>
          <Sparkles className="size-3.5" />
          {suggestionLabels.reply}
        </button>
        {(Object.keys(toneLabels) as Tone[]).map((tone) => (
          <button
            key={tone}
            type="button"
            aria-label={`怎麼回（${toneLabels[tone]}）`}
            className="btn h-8 border border-accent/30 px-2 text-xs text-accent-fg hover:bg-accent/10"
            disabled={busy}
            onClick={() => onSuggest('reply', tone)}
          >
            {toneLabels[tone]}
          </button>
        ))}
      </div>
      <div role="group" aria-label="AI 建議" className="flex flex-wrap items-center gap-1">
        {(Object.keys(suggestionLabels) as Suggestion[]).filter((mode) => mode !== 'reply').map((mode) => (
          <button key={mode} type="button" className={button} disabled={busy} onClick={() => onSuggest(mode)}>
            {suggestionLabels[mode]}
          </button>
        ))}
      </div>
    </div>
  )
}

export function SuggestionResult({ suggestion }: Pick<AssistantState, 'suggestion'>) {
  if (!suggestion) return null
  return (
    <section role="status" className="rounded-lg border border-accent/30 bg-accent/5 p-2 text-sm">
      <p className="m-0 flex items-center gap-1 text-xs font-medium text-accent-fg">
        {suggestion.busy && <LoaderCircle className="size-3 motion-safe:animate-spin" />}
        AI 建議 · {suggestionLabels[suggestion.mode]}{suggestion.tone ? `（${toneLabels[suggestion.tone]}）` : ''}{suggestion.busy ? '中…' : ''}
      </p>
      {suggestion.error && <p className="m-0 mt-1 text-warning">{suggestion.error}</p>}
      {suggestion.text && (
        <>
          <SuggestionText text={suggestion.text} />
          <p className="m-0 text-xs text-muted">依近期字幕產生，請核對原話。建議不會存入會議紀錄。</p>
        </>
      )}
    </section>
  )
}

function SuggestionText({ text }: { text: string }) {
  const { main, translation } = splitReply(text)
  return (
    <>
      <p className="my-1 leading-6 whitespace-pre-wrap break-words">{main}</p>
      {translation && <p className="my-1 text-xs leading-5 whitespace-pre-wrap break-words text-muted">{translation}</p>}
    </>
  )
}
