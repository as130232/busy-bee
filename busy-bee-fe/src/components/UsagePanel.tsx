import { useEffect, useState } from 'react'
import { getMonthlyUsage, type MonthlyUsage } from '../services/api/client'
import { getIdToken } from '../services/token'

type Rates = Record<string, string>

function readRates(key: string): Rates {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (parsed && typeof parsed === 'object' && Object.values(parsed).every(x => typeof x === 'string')) return parsed as Rates
  } catch { /* 私密瀏覽可直接輸入本次費率 */ }
  return {}
}

function rate(value?: string) {
  return value && /^\d+(\.\d+)?$/.test(value) && Number.isFinite(+value) ? +value : null
}

export function estimate(usage: MonthlyUsage, rates: Rates) {
  const live = rate(rates.live)
  if (usage.liveSeconds && live == null) return null
  let total = usage.liveSeconds / 60 * (live ?? 0)
  for (const row of usage.models) {
    const input = rate(rates[row.model + ':in'])
    const output = rate(rates[row.model + ':out'])
    if (input == null || output == null) return null
    total += (row.inputTokens * input + row.outputTokens * output) / 1_000_000
  }
  return total
}

export function UsagePanel({ owner }: { owner: string }) {
  const key = 'bb:rates:' + owner
  const [rates, setRates] = useState(() => readRates(key))
  const [usage, setUsage] = useState<MonthlyUsage>()
  const [failed, setFailed] = useState(false)
  const [temporary, setTemporary] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    void getIdToken().then(getMonthlyUsage).then(value => {
      if (active) { setFailed(false); setUsage(value) }
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [refresh, owner])

  function field(id: string, label: string) {
    return <label className="block min-w-0 text-xs text-muted">{label}
      <input className="input mt-1 w-full" inputMode="decimal" maxLength={16} placeholder="未設定"
        value={rates[id] ?? ''} onChange={e => {
          const next = { ...rates, [id]: e.target.value.trim() }
          setRates(next)
          try { localStorage.setItem(key, JSON.stringify(next)) } catch { setTemporary(true) }
        }} />
    </label>
  }

  const total = usage && estimate(usage, rates)
  const budget = rate(rates.budget)
  return <div className="space-y-3 text-sm">
    <div className="flex items-center justify-between gap-2">
      <span>{failed ? '無法讀取用量' : usage ? usage.month + '（台北時間）' : '正在載入用量…'}</span>
      <button className="text-accent-fg" type="button" onClick={() => setRefresh(n => n + 1)}>更新用量</button>
    </div>
    {usage && !failed && <>
      <p>即時辨識 {(usage.liveSeconds / 60).toFixed(1)} 分鐘</p>
      {usage.models.map(row => <div className="break-words" key={row.model}>
        <strong>{row.model}</strong> · {row.requests} 次
        <p className="text-xs text-muted">輸入 {row.inputTokens.toLocaleString()} ／ 輸出含推理 {row.outputTokens.toLocaleString()} tokens</p>
      </div>)}
      <p className="font-medium">{total == null ? '請填妥費率以估算費用' : '本月估計 US$ ' + total.toFixed(4)}</p>
      {total != null && budget != null && budget > 0 && total >= budget * 0.8 &&
        <p role="status" className="text-amber-600">{total >= budget ? '已達本月預算' : '用量已達預算的 80%'}</p>}
      <details>
        <summary className="cursor-pointer text-accent-fg">設定每月預算與費率（美元）</summary>
        <div className="mt-3 space-y-3">
          {field('budget', '每月預算（僅提醒）')}
          {field('live', '即時辨識每分鐘')}
          {usage.models.map(({ model }) => <fieldset key={model}>
            <legend className="mb-1">{model} 每百萬 tokens</legend>
            <div className="grid grid-cols-2 gap-2">{field(model + ':in', '輸入')}{field(model + ':out', '輸出含推理')}</div>
          </fieldset>)}
          <p className="text-xs text-muted">{temporary ? '瀏覽器無法儲存費率，本次有效。' : '費率與預算只儲存在本機，請依實際合約填寫。'}</p>
        </div>
      </details>
      <p className="text-xs text-muted">僅計入啟用統計後有回報的 Gemini 生成與本月即時辨識。未計錄音轉寫、向量化、折扣與級距，實際費用以帳單為準。</p>
    </>}
  </div>
}
