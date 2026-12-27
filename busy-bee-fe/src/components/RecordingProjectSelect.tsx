import { useLibrary } from '../hooks/useLibrary'

/** 一般錄音和檔案上傳只需要專案 ID，不預先載入歷史會議。 */
export function RecordingProjectSelect({ value, onChange, disabled }: {
  value?: string
  onChange: (id?: string) => void
  disabled?: boolean
}) {
  const { library, error, reload } = useLibrary()
  const projects = library?.projects ?? []
  if (!value && !projects.length && !error) return null
  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-1">
      {(!!value || projects.length > 0) && (
        <label className="flex w-full items-center gap-2 text-sm text-muted">
          <span className="shrink-0">所屬專案</span>
          <select
            className="input h-10 min-w-0 flex-1"
            disabled={disabled}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value || undefined)}
          >
            <option value="">不指定專案</option>
            {value && !projects.some((p) => p.id === value) && (
              <option value={value}>{library ? '原專案已不在清單中' : '沿用原專案'}</option>
            )}
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {error && (
        <button type="button" className="btn btn-ghost h-9 px-2 text-xs" disabled={disabled} onClick={reload}>
          專案清單載入失敗，點此重試
        </button>
      )}
    </div>
  )
}
