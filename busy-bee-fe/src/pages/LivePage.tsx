import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, FileText, LoaderCircle, Mic, MicOff, Radio, Square, TriangleAlert } from 'lucide-react'

import { ContextPicker, type ContextItem } from '../components/live/ContextPicker'
import { AudioLevels, MarkButton, SuggestionResult, TranslationSelect } from '../components/live/LiveControls'
import { LiveMiniWindow } from '../components/live/LiveMiniWindow'
import { LiveAskPanel } from '../components/live/LiveAskPanel'
import { LiveNotesPanel } from '../components/live/LiveNotesPanel'
import { LiveTranscriptPanel } from '../components/live/LiveTranscriptPanel'
import { LanguageSelect } from '../components/LanguageSelect'
import { ProjectPicker } from '../components/ProjectPicker'
import { ScenarioToggle } from '../components/ScenarioToggle'
import { Sheet } from '../components/Sheet'
import { useApiCall } from '../hooks/useApiCall'
import { useAuth } from '../hooks/useAuth'
import { useLiveSession } from '../hooks/useLiveSession'
import { isLiveSupported, supportsTabAudio, type AudioMode } from '../live/audio'
import type { CaptionDisplay, Translation } from '../live/assistant'
import type { ChannelState, ContextInput, SessionState } from '../live/session'
import { getMeeting, listMeetingContexts, type Language, type MeetingContext, type Scenario } from '../services/api/client'
import { formatClock, formatFileStamp } from '../utils/format'

const channelLabel: Record<ChannelState, string> = {
  off: '未啟用',
  connecting: '連線中',
  open: '即時辨識中',
  reconnecting: '重新連線中',
  failed: '即時辨識已停用',
  quota: '本月額度已用完',
  stopped: '已停止',
}

/** 停止分享後自動結束的倒數秒數。 */
const AUTO_FINISH_SECONDS = 30

/** 即時會議（F-LIVE）：開始前設定 → 會議中（重點／逐字稿／提問）→ 結束上傳。 */
export function LivePage() {
  const navigate = useNavigate()
  const { session, state } = useLiveSession()

  useEffect(() => {
    if (state.phase === 'done') navigate(state.temporary ? '/meetings' : `/meetings/${state.meetingId}`, { replace: true })
  }, [state.phase, state.meetingId, state.temporary, navigate])

  if (!isLiveSupported()) {
    return (
      <Shell>
        <p className="m-0 rounded-xl border border-border bg-surface p-4 text-sm">
          這個瀏覽器無法擷取即時音訊。請使用支援麥克風的新版瀏覽器，或改用一般錄音。
        </p>
      </Shell>
    )
  }
  if (state.phase === 'idle' || state.phase === 'starting') {
    return <LiveSetup starting={state.phase === 'starting'} error={state.error} onStart={(i) => void session.start(i)} />
  }
  if (state.phase === 'live') return <LiveView state={state} session={session} />
  return <LiveFinishing state={state} onRetry={() => void session.retryUpload()} />
}

function Shell({ children, back = true }: { children: React.ReactNode; back?: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-8">
      <header className="flex items-center gap-2">
        {back && (
          <Link to="/" className="btn btn-ghost size-11 shrink-0 px-0" aria-label="返回">
            <ChevronLeft className="size-5" />
          </Link>
        )}
        <h1 className="m-0 flex items-center gap-2 text-lg font-semibold">
          <Radio className="size-5 text-rose-500" />
          即時會議
        </h1>
      </header>
      {children}
    </div>
  )
}

// ---- 開始前 ----

type PendingContext = { key: string; input: ContextInput; fromProject?: boolean }

function LiveSetup({
  starting,
  error,
  onStart,
}: {
  starting: boolean
  error: string | null
  onStart: (input: Parameters<ReturnType<typeof useLiveSession>['session']['start']>[0]) => void
}) {
  const { user } = useAuth()
  const call = useApiCall()
  const [params] = useSearchParams()
  const scheduledId = params.get('scheduled') || undefined
  const { state: defaults } = useLocation()
  const [title, setTitle] = useState(() => `會議 ${formatFileStamp(new Date())}`)
  const [scenario, setScenario] = useState<Scenario>(defaults?.scenario ?? 'meeting')
  const [language, setLanguage] = useState<Language>(defaults?.language ?? 'zh-TW')
  const [mode, setMode] = useState<AudioMode>(() => supportsTabAudio() ? 'tab' : 'mic')
  const [systemAudio, setSystemAudio] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const [projectId, setProjectId] = useState<string>()
  const [initialProjectId, setInitialProjectId] = useState<string>()
  const [scheduleState, setScheduleState] = useState<'loading' | 'ready' | 'failed'>(scheduledId ? 'loading' : 'ready')
  const [pending, setPending] = useState<PendingContext[]>([])
  const [existing, setExisting] = useState<MeetingContext[]>([])

  // 從排程開始：帶入排程的標題、情境、語言與已上傳的會前資料
  useEffect(() => {
    if (!scheduledId || scheduleState !== 'loading') return
    let cancelled = false
    void (async () => {
      try {
        const [{ meeting }, { contexts }] = await Promise.all([
          call(getMeeting, scheduledId),
          call(listMeetingContexts, scheduledId),
        ])
        if (cancelled) return
        setTitle(meeting.title)
        setScenario(meeting.scenario)
        setLanguage(meeting.language)
        setInitialProjectId(meeting.projectId)
        setExisting(contexts)
        setScheduleState('ready')
      } catch {
        if (!cancelled) setScheduleState('failed')
      }
    })()
    return () => { cancelled = true }
  }, [scheduledId, scheduleState, call])

  if (scheduleState !== 'ready') {
    return (
      <Shell>
        {scheduleState === 'loading'
          ? <p role="status">讀取排程與會前資料中…</p>
          : <button className="btn btn-secondary" type="button" onClick={() => setScheduleState('loading')}>無法讀取排程，重新載入</button>}
      </Shell>
    )
  }

  const items: ContextItem[] = [
    ...existing.map((c) => ({ key: c.id, title: c.title, detail: `${c.chars.toLocaleString()} 字` })),
    ...pending.map((p) => ({
      key: p.key,
      title: p.input instanceof File ? p.input.name : p.input.title || '貼上的文字',
      detail: '開始後上傳',
    })),
  ]

  return (
    <Shell back={!starting}>
      <fieldset disabled={starting} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
          <label className="flex flex-col gap-1 text-sm">
            標題
            <input className="input" value={title} readOnly={!!scheduledId} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <ScenarioToggle value={scenario} onChange={setScenario} disabled={!!scheduledId} />
            <LanguageSelect live value={language} onChange={setLanguage} disabled={!!scheduledId} />
          </div>
          {!scheduledId && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-accent" checked={temporary} onChange={(event) => setTemporary(event.target.checked)} />
              <span>
                僅即時輔助（不保留會議紀錄）
                {temporary && (
                  <span className="mt-1 block text-xs leading-5 text-warning">
                    仍會傳送音訊做即時辨識、使用 AI，並在伺服器暫存會議與會前資料。沒有錄音檔或本機備份。
                    正常結束時會刪除這場會議。異常關閉可回紀錄列表手動刪除，最後一次連線回報超過 24 小時後，伺服器會在運行時補清。
                  </span>
                )}
              </span>
            </label>
          )}
        </section>

        <section className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
          <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
            <FileText className="size-4" />
            會前資料（選填）
          </h2>
          <p className="m-0 text-xs text-muted">議程、規格、背景說明等，讓 AI 更懂上下文、專有名詞也辨識得更準。</p>
          <ProjectPicker
            initialId={initialProjectId}
            onSelect={(inputs, id) => {
              setProjectId(id || undefined)
              const selected = inputs.map((input) => ({ key: crypto.randomUUID(), input, fromProject: true }))
              setPending((p) => [...p.filter((item) => !item.fromProject), ...selected])
            }}
          />
          <ContextPicker
            items={items}
            onAddText={(t) => setPending((p) => [...p, { key: crypto.randomUUID(), input: t }])}
            onAddFile={(f) => setPending((p) => [...p, { key: crypto.randomUUID(), input: f }])}
            onRemove={(key) => setPending((p) => p.filter((x) => x.key !== key))}
          />
        </section>

        <section className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-4 text-sm">
          <h2 className="m-0 text-sm font-semibold">音訊來源</h2>
          {supportsTabAudio() && (
            <label className="flex items-center gap-2 py-1">
              <input type="radio" name="source" className="accent-accent" checked={mode === 'tab'} onChange={() => setMode('tab')} />
              瀏覽器分頁{systemAudio ? '或桌面' : ''}＋麥克風
            </label>
          )}
          {typeof navigator.mediaDevices?.getUserMedia === 'function' && (
            <label className="flex items-center gap-2 py-1">
              <input type="radio" name="source" className="accent-accent" checked={mode === 'mic'} onChange={() => setMode('mic')} />
              僅麥克風（手機或現場會議）
            </label>
          )}
          {mode === 'tab' ? (
            <>
              <label className="flex items-center gap-2 py-1">
                <input type="checkbox" className="accent-accent" checked={systemAudio} onChange={(e) => setSystemAudio(e.target.checked)} />
                允許分享桌面系統音訊（依瀏覽器與系統支援）
              </label>
              {systemAudio && (
                <p className="m-0 text-xs leading-5 text-warning">
                  分享整個螢幕並勾選系統音訊時，可能會收進其他程式的聲音和通知。只擷取音訊，不錄製或上傳畫面。
                  若沒有音訊選項，請改用分頁或僅麥克風。
                </p>
              )}
              <p className="m-0 flex items-center gap-2">
                {user?.liveMicTranscription ? <Mic className="size-4" /> : <MicOff className="size-4 text-muted" />}
                麥克風即時辨識：{user?.liveMicTranscription ? '開' : '關（省錢模式）'}
                {!starting && <Link to="/settings" className="ml-auto text-xs text-accent-fg">
                  設定
                </Link>}
              </p>
              <p className="m-0 text-xs text-muted">
                {temporary
                  ? '關閉時只會即時辨識分享的分頁。'
                  : '這個開關只影響即時辨識。允許麥克風權限後，兩路聲音都會存入錄音檔。'}
              </p>
            </>
          ) : (
            <p className="m-0 text-xs leading-5 text-muted">
              只會辨識麥克風收到的現場聲音，無法直接擷取其他 App 的通話。請保持畫面開啟，避免切到背景或鎖定螢幕。
            </p>
          )}
        </section>

        <ol className="m-0 flex flex-col gap-1 pl-5 text-xs text-muted">
          {mode === 'tab' && (
            <>
              <li>開始後選擇有聲音的分頁（如 Meet、Teams 或 Zoom 網頁版）{systemAudio && '或整個螢幕'}，並勾選音訊分享。</li>
              <li>建議戴耳機，避免麥克風再次收到對方的聲音。</li>
            </>
          )}
          <li>請先告知與會者本場會使用{temporary ? '即時語音辨識' : '錄音'}與 AI 整理。</li>
        </ol>

        {error && <p className="m-0 text-sm text-danger">{error}</p>}

        <button
          type="button"
          className="btn btn-primary h-12"
          disabled={starting || !title.trim()}
          onClick={() =>
            onStart({
              title: title.trim(),
              scenario,
              language,
              mode,
              systemAudio: mode === 'tab' && systemAudio,
              temporary: !scheduledId && temporary,
              projectId,
              micTranscription: user?.liveMicTranscription ?? false,
              scheduledMeetingId: scheduledId,
              contexts: pending.map((p) => p.input),
            })
          }
        >
          {starting ? <LoaderCircle className="size-4 motion-safe:animate-spin" /> : <Radio className="size-4" />}
          開始即時會議
        </button>
      </fieldset>
    </Shell>
  )
}

// ---- 會議中 ----

type MobileTab = 'notes' | 'transcript' | 'ask'

function LiveView({ state, session }: { state: SessionState; session: ReturnType<typeof useLiveSession>['session'] }) {
  const [tab, setTab] = useState<MobileTab>('transcript')
  const [display, setDisplay] = useState<CaptionDisplay>('original')
  const [lastTarget, setLastTarget] = useState<Translation>(state.language === 'en-US' ? 'translate-zh' : 'translate-en')
  const changeDisplay = (next: CaptionDisplay) => {
    if (next === 'original') {
      if (state.translation) setLastTarget(state.translation)
      session.setTranslation(null)
    } else if (!state.translation) {
      session.setTranslation(lastTarget)
    }
    setDisplay(next)
  }
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [contextsOpen, setContextsOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [countdown, setCountdown] = useState(AUTO_FINISH_SECONDS)
  const [cancelled, setCancelled] = useState(false)
  const autoEnding = state.sourceEnded && !cancelled
  const cancelEnd = () => {
    if (autoEnding) setCancelled(true)
    setConfirmEnd(false)
  }

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // 停止分享 → 倒數後自動結束
  useEffect(() => {
    if (!autoEnding) return
    const t = setInterval(() => setCountdown((c) => c - 1), 1000)
    return () => clearInterval(t)
  }, [autoEnding])
  useEffect(() => {
    if (autoEnding && countdown <= 0) void session.finish()
  }, [autoEnding, countdown, session])

  const elapsed = state.startedAt ? Math.floor((now - state.startedAt) / 1000) : 0
  const liveOff = state.liveDisabled
  const contextItems = useMemo<ContextItem[]>(
    () => state.contexts.map((c) => ({ key: c.id, title: c.title, detail: `${c.chars.toLocaleString()} 字` })),
    [state.contexts],
  )

  const notes = (
    <LiveNotesPanel
      notes={state.notes}
      busy={state.notesBusy}
      error={state.notesError}
      updatedAt={state.notesUpdatedAt}
      disabled={liveOff}
      onRefresh={() => void session.updateNotesNow()}
    />
  )
  const transcript = (compact = false) => (
    <>
      <TranslationSelect state={state} session={session} display={display} onChange={changeDisplay} />
      <LiveTranscriptPanel
        lines={state.lines}
        compact={compact}
        display={display}
        interim={state.interim}
        translations={state.translations}
        micOnly={state.mode === 'mic'}
      />
    </>
  )
  const ask = <LiveAskPanel state={state} session={session} />
  const hasAudio = !state.recordingInterrupted && !state.noAudio && (
    state.temporary
      ? state.remoteState === 'open' || state.localState === 'open'
      : (state.mode === 'tab' && !state.sourceEnded) || (!state.micDenied && !state.micEnded)
  )
  const timer = (
    <span className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
      <span className={`size-2 rounded-full ${hasAudio ? 'motion-safe:animate-pulse' : ''} ${state.temporary ? 'bg-accent' : 'bg-rose-500'}`} />
      {state.temporary ? '僅即時' : state.recordingInterrupted ? '錄音中斷' : '錄音中'} {formatClock(elapsed)}
    </span>
  )
  const status = (
    <span className="text-xs text-muted">
      {state.mode === 'tab' && <>{state.desktop ? '桌面' : '分頁'} · {channelLabel[state.remoteState]} </>}
      {state.localState !== 'off' && <>麥克風 · {channelLabel[state.localState]}</>}
      {state.language === 'auto' && ' · 即時用中文'}
    </span>
  )
  const notices = (
    <div role="status" className="flex shrink-0 flex-col gap-1 bg-amber-500/10 px-3 py-2 text-xs text-warning empty:hidden">
      {state.recordingInterrupted && <Notice>錄音已中斷。請結束並上傳已錄部分，再開新會議繼續錄音。</Notice>}
      {state.liveDisabled && <Notice>本月即時辨識額度已用完。{!state.temporary && !state.recordingInterrupted && '錄音仍會繼續。'}</Notice>}
      {(state.remoteState === 'failed' || state.localState === 'failed') && (
        <Notice>部分即時辨識連線失敗。{!state.temporary && !state.recordingInterrupted && '錄音仍會繼續。'}</Notice>
      )}
      {state.sourceEnded && !autoEnding && (
        <Notice>已停止分享{state.desktop ? '桌面' : '分頁'}。{state.micDenied || state.micEnded || (state.temporary && state.localState === 'off')
          ? '目前沒有音訊來源。'
          : '現在只接收麥克風的聲音。'}</Notice>
      )}
      {(state.micDenied || state.micEnded) && (
        <Notice>
          <span>
            {state.micDenied ? '沒有麥克風權限。' : '麥克風已中斷。'}
            <button
              type="button"
              className="font-semibold underline underline-offset-2 disabled:opacity-60"
              disabled={state.micReconnecting}
              onClick={() => void session.reconnectMic()}
            >
              {state.micReconnecting ? '連接中…' : '重新連接麥克風'}
            </button>
            {state.micError && <span className="ml-1">（{state.micError}）</span>}
          </span>
        </Notice>
      )}
      {state.noAudio && (
        <Notice>持續收不到聲音，請檢查{state.mode === 'tab' && !state.sourceEnded && '音訊分享設定與'}麥克風權限。</Notice>
      )}
      {state.backupFailed && <Notice>本機備份無法使用，請勿關閉這個分頁直到上傳完成。</Notice>}
      {state.contextError && <Notice>{state.contextError}</Notice>}
    </div>
  )
  const endConfirmation = (
    <>
      <p className="m-0 text-sm">
        {autoEnding && `已停止分享${state.desktop ? '桌面' : '分頁'}，${Math.max(countdown, 0)} 秒後自動結束。`}
        {state.temporary
          ? '結束後會清除這場會議、會前資料和筆記，無法復原。'
          : '結束後會上傳錄音，自動產生完整紀錄。'}
      </p>
      {state.suggestion?.mode === 'closing' && <SuggestionResult suggestion={state.suggestion} />}
      <button type="button" className="btn btn-secondary h-9" disabled={!!state.suggestion?.busy}
        onClick={() => {
          if (autoEnding) setCancelled(true)
          setConfirmEnd(true)
          session.suggest('closing')
        }}>
        會末檢查 · 查看可能遺漏的事項
      </button>
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary flex-1" onClick={cancelEnd}>
          {autoEnding ? '取消倒數' : '繼續會議'}
        </button>
        <button type="button" className="btn btn-danger flex-1" onClick={() => void session.finish()}>
          {state.temporary ? '結束並刪除' : '結束並上傳'}
        </button>
      </div>
    </>
  )

  return (
    <div className="flex h-dvh min-h-[24rem] flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
        {timer}
        <AudioLevels state={state} session={session} />
        {status}
        {state.usage && (
          <span className="text-xs text-muted tabular-nums">
            本月 {state.usage.usedMinutes}/{state.usage.limitMinutes} 分
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <LiveMiniWindow>
            <div className="flex flex-wrap items-center gap-2 pr-7">
              {timer}
              {status}
            </div>
            {notices}
            {autoEnding || confirmEnd ? endConfirmation : (
              <>
                <div className="flex min-h-32 flex-1 flex-col">{transcript(true)}</div>
                <div className="max-h-24 shrink-0 overflow-y-auto rounded-lg bg-accent/10 px-2 py-1.5 text-xs leading-5">
                  <strong className="text-accent-fg">即時重點　</strong>
                  {state.notes.current || state.notes.points.at(-1) || '累積對話後會自動整理'}
                  {state.notes.current && state.notes.points.length > 0 && <div>{state.notes.points.at(-1)}</div>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <MarkButton state={state} session={session} />
                  <button type="button" className="btn btn-secondary h-9 px-2 text-xs"
                    disabled={state.notesBusy || liveOff} onClick={() => void session.updateNotesNow()}>
                    更新重點
                  </button>
                  <button type="button" className="btn btn-danger h-9 px-2 text-xs" onClick={() => setConfirmEnd(true)}>結束</button>
                </div>
                <div className="flex min-h-48 flex-[1.2] flex-col">{ask}</div>
              </>
            )}
          </LiveMiniWindow>
          <MarkButton state={state} session={session} />
          <button type="button" className="btn btn-secondary h-9 gap-1 px-2 text-xs" onClick={() => setContextsOpen(true)}>
            <FileText className="size-4" />
            會前資料{state.contexts.length > 0 && ` ${state.contexts.length}`}
          </button>
          <button type="button" className="btn btn-danger h-9 gap-1 px-2 text-xs" onClick={() => setConfirmEnd(true)}>
            <Square className="size-3.5" />
            結束
          </button>
        </div>
      </header>
      {notices}

      {/* 寬版：左（重點＋提問）右（逐字稿）；窄版：頁籤切換 */}
      <nav className="flex shrink-0 border-b border-border md:hidden">
        {(
          [
            ['notes', '重點'],
            ['transcript', '逐字稿'],
            ['ask', '提問與建議'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`-mb-px h-10 flex-1 border-b-2 text-sm font-medium ${tab === k ? 'border-accent text-fg' : 'border-transparent text-muted'}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </nav>
      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:grid-cols-2 md:grid-rows-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="即時重點" className={tab === 'notes' ? 'flex' : 'hidden md:flex'}>{notes}</Panel>
        <Panel title="即時逐字稿" className={`md:col-start-2 md:row-span-2 md:row-start-1 ${tab === 'transcript' ? 'flex' : 'hidden md:flex'}`}>
          {transcript()}
        </Panel>
        <Panel title="提問與建議" className={tab === 'ask' ? 'flex' : 'hidden md:flex'}>{ask}</Panel>
      </main>
      {(confirmEnd || autoEnding) && (
        <Sheet onClose={cancelEnd} className="max-h-[85dvh] overflow-y-auto">
          {endConfirmation}
        </Sheet>
      )}
      {contextsOpen && !confirmEnd && !autoEnding && (
        <Sheet onClose={() => setContextsOpen(false)} className="max-h-[85dvh] overflow-y-auto">
          <h2 className="m-0 text-base font-semibold">會前資料</h2>
          <ContextPicker
            items={contextItems}
            busy={state.contextBusy}
            error={state.contextError}
            onAddText={(t) => void session.addContext(t)}
            onAddFile={(f) => void session.addContext(f)}
          />
        </Sheet>
      )}
    </div>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="m-0 flex items-start gap-1.5">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
      {children}
    </p>
  )
}

function Panel({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-h-0 min-w-0 flex-col gap-2 md:rounded-xl md:border md:border-border md:bg-surface md:p-3 ${className}`}>
      <h2 className="m-0 hidden text-sm font-semibold md:block">{title}</h2>
      {children}
    </section>
  )
}

// ---- 結束 ----

function LiveFinishing({ state, onRetry }: { state: SessionState; onRetry: () => void }) {
  return (
    <Shell back={state.phase === 'error'}>
      <section className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface p-6 text-center">
        {state.phase === 'error' ? (
          <>
            <p className="m-0 text-sm text-danger">{state.error}</p>
            {state.temporary || state.recordingEmpty
              ? <Link to="/meetings" className="text-sm text-accent-fg">回紀錄列表</Link>
              : <p className="m-0 text-xs text-muted">{state.backupFailed
                ? '無法確認本機備份完整，請留在此頁重試上傳。'
                : '錄音已保存在這台裝置，重試或重新開啟 Busy Bee 後仍可上傳。'}</p>}
            {!state.recordingEmpty && (
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                {state.temporary ? '重試刪除' : '重試上傳'}
              </button>
            )}
          </>
        ) : (
          <>
            <LoaderCircle className="size-6 motion-safe:animate-spin text-accent" />
            <p className="m-0 text-sm">
              {state.temporary ? '正在清除會議紀錄…' : state.phase === 'finishing' ? '結束會議中…' : `上傳錄音中… ${state.uploadPercent}%`}
            </p>
            <p className="m-0 text-xs text-muted">請勿關閉分頁，完成後會自動跳轉。</p>
          </>
        )}
      </section>
    </Shell>
  )
}
