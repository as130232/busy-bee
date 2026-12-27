// Package meeting 定義會議 entity、狀態機與相關 port interface（零外部依賴）。
package meeting

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// Status 會議處理狀態機：
// scheduled → pending → transcribing → analyzing → completed | failed；failed 可 retry 回 pending。
// 即時會議（F-LIVE）：（新建）或 scheduled → live → scheduled（結束、待上傳音訊）→ pending → …
type Status string

const (
	StatusScheduled    Status = "scheduled"
	StatusLive         Status = "live"
	StatusPending      Status = "pending"
	StatusTranscribing Status = "transcribing"
	StatusAnalyzing    Status = "analyzing"
	StatusCompleted    Status = "completed"
	StatusFailed       Status = "failed"
)

var transitions = map[Status][]Status{
	StatusScheduled:    {StatusPending, StatusLive},
	StatusLive:         {StatusScheduled},
	StatusPending:      {StatusTranscribing, StatusFailed},
	StatusTranscribing: {StatusAnalyzing, StatusFailed},
	StatusAnalyzing:    {StatusCompleted, StatusFailed},
	StatusFailed:       {StatusPending}, // 手動 retry
	StatusCompleted:    {},              // 終態
}

func (s Status) IsValid() bool {
	_, ok := transitions[s]
	return ok
}

func (s Status) CanTransitionTo(next Status) bool {
	for _, t := range transitions[s] {
		if t == next {
			return true
		}
	}
	return false
}

// Scenario 紀錄情境：決定 AI 產出的結構化區塊模板。
// meeting（會議）為預設；casual（閒聊）著重重點/結論/待辦；interview（面試）著重問答/評估/後續；
// idea（想法）為生成型——AI 不只整理，還延伸擴充、分析優缺點與風險（允許超出逐字稿）。
// 日後新增情境 = 新 prompt 模板 + section 定義 + 此處常數與 IsValid。
type Scenario string

const (
	ScenarioMeeting   Scenario = "meeting"
	ScenarioCasual    Scenario = "casual"
	ScenarioInterview Scenario = "interview"
	ScenarioIdea      Scenario = "idea"
)

func (s Scenario) IsValid() bool {
	return s == ScenarioMeeting || s == ScenarioCasual || s == ScenarioInterview || s == ScenarioIdea
}

// ParseScenario 將字串轉為 Scenario；無效或空值一律回退預設 meeting（不回錯，容忍舊資料）。
func ParseScenario(s string) Scenario {
	sc := Scenario(s)
	if sc.IsValid() {
		return sc
	}
	return ScenarioMeeting
}

// Language STT 辨識語言：zh-TW（繁中，預設）/ en-US（英文）/ auto（自動偵測）。
// auto 走 Deepgram detect_language=true；偵測為中文時輸出為簡體，需後製簡轉繁
// （infrastructure/stt/deepgram.go），偵測為英文時中英夾雜斷詞略遜於明確指定語言。
type Language string

const (
	LanguageZhTW Language = "zh-TW"
	LanguageEnUS Language = "en-US"
	LanguageAuto Language = "auto"
)

func (l Language) IsValid() bool {
	return l == LanguageZhTW || l == LanguageEnUS || l == LanguageAuto
}

// ParseLanguage 將字串轉為 Language；無效或空值一律回退 zh-TW（不回錯，容忍舊資料，比照 ParseScenario）。
func ParseLanguage(s string) Language {
	l := Language(s)
	if l.IsValid() {
		return l
	}
	return LanguageZhTW
}

// SummaryPoint 區塊內的一個重點。Text 為必填內容（純條列時即內容，卡片時為說明）；
// Heading 有值時渲染成卡片標題，Speaker 有值時顯示講者徽章（多為 meeting 情境）。
// StartMs 有值時為該重點主要依據的逐字稿片段起始毫秒，供前端點擊跳轉音檔。
type SummaryPoint struct {
	Text    string `json:"text"`
	Heading string `json:"heading,omitempty"`
	Speaker string `json:"speaker,omitempty"`
	StartMs *int   `json:"startMs,omitempty"`
}

// UnmarshalJSON 容忍 LLM 回裸字串的情形：字串收斂成 {Text: s}，避免整段解析失敗。
func (p *SummaryPoint) UnmarshalJSON(data []byte) error {
	var s string
	if err := json.Unmarshal(data, &s); err == nil {
		p.Text = s
		return nil
	}
	// 用別名避免遞迴呼叫本方法。
	type alias SummaryPoint
	var a alias
	if err := json.Unmarshal(data, &a); err != nil {
		return err
	}
	*p = SummaryPoint(a)
	return nil
}

// SummarySection AI 依情境產生的一個結構化區塊。
// Type 為穩定機器識別（如 "decisions"）；Title 為顯示標題；Items 為區塊內的重點。
type SummarySection struct {
	Type  string         `json:"type"`
	Title string         `json:"title"`
	Items []SummaryPoint `json:"items"`
}

// Summarizer 依情境產生結構化摘要區塊的 port（Gemini 實作在 infrastructure/llm）。
// 與行動項抽取（actionitem.Extractor）分離，各自一次 LLM 呼叫。
// background 為會前資料段落（meetingcontext.PromptBlock，F-LIVE）；空字串＝無，prompt 與原本相同。
type Summarizer interface {
	Summarize(ctx context.Context, transcript string, scenario Scenario, background string) (SummaryResult, error)
}

// SummaryResult 摘要結果：結構化區塊 + AI 建議的主題標籤（自動分類，與手動標籤共用同一欄位）+ AI 建議的會議標題。
type SummaryResult struct {
	Sections []SummarySection
	Tags     []string
	Title    string
}

// AudioAvailable 在排程尚未清除過期音檔時也禁止新簽發下載網址或開始校正。
func (m Meeting) AudioAvailable(now time.Time) bool {
	return !m.Temporary && !m.AudioDeleting && m.AudioGCSPath != "" &&
		(m.AudioExpiresAt == nil || m.AudioExpiresAt.After(now))
}

type Meeting struct {
	Temporary      bool
	SuggestedTitle string
	ID             uuid.UUID
	UserID         uuid.UUID
	Title          string
	AudioGCSPath   string
	ProjectID      string
	AudioExpiresAt *time.Time
	AudioDeleting  bool
	// SourceURL 匯入來源（YouTube/Podcast/直接音檔連結）；非空表示音檔由 worker 抓取而非前端上傳。
	SourceURL string
	Status    Status
	// Scenario 紀錄情境（會議/閒聊）；預設 meeting，決定 AI 產出的區塊模板。
	Scenario Scenario
	// Language STT 辨識語言；預設 zh-TW，決定 Deepgram language/detect_language 參數。
	Language Language
	// Tags 使用者自訂標籤（手動分類；本人限定，去空白去重）。
	Tags       []string
	Transcript string
	// Summary 一句話摘要（TL;DR）；分析階段由 LLM 產生，未處理則為空。
	Summary string
	// SummarySections 依情境產生的結構化摘要區塊；未處理則為空。
	SummarySections []SummarySection
	SummaryPins     []string
	// TranscriptSegments 分講者逐字稿；供應商支援 diarization 時填入，否則為空。
	TranscriptSegments []TranscriptSegment
	// SpeakerNames 講者代號 → 使用者自訂顯示名（如 {"A":"Ben"}）；限本場會議內。
	SpeakerNames    map[string]string
	DurationSeconds int
	ErrorMessage    string
	ScheduledAt     *time.Time
	RemindBeforeMin int
	ProcessedAt     *time.Time
	// LiveNotes 即時會議結束時保存的會議中筆記；非即時會議為 nil。
	LiveNotes *LiveNotes
	// LiveSeconds 本場即時辨識累計秒數（月用量上限計算用）。
	LiveSeconds int
	// LiveStartedAt 開始即時會議的時間；非即時會議為 nil。
	LiveStartedAt *time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

// Repository 會議資料存取 port（pgx 實作在 infrastructure/db）。
type Repository interface {
	Create(ctx context.Context, m Meeting) (Meeting, error)
	GetForUser(ctx context.Context, id, userID uuid.UUID) (Meeting, error)
	// Get 不帶 user 過濾，僅供 worker 內部使用。
	Get(ctx context.Context, id uuid.UUID) (Meeting, error)
	UpdateStatus(ctx context.Context, id uuid.UUID, from, to Status) (Meeting, error)
	// SaveTranscript 儲存攤平純文字、分講者片段與時長；不支援 diarization 時 segments 傳 nil。
	// 以 (id, userID) 落庫，owner 條件由 DB 保證（safe-by-construction，防未來誤用越權寫入）。
	SaveTranscript(ctx context.Context, id, userID uuid.UUID, transcript string, segments []TranscriptSegment, durationSeconds int) (Meeting, error)
	// SaveSummary 儲存會議一句話摘要（分析階段產生）；以 (id, userID) 落庫。
	SaveSummary(ctx context.Context, id, userID uuid.UUID, summary string) (Meeting, error)
	// SaveSummarySections 儲存依情境產生的結構化摘要區塊（分析階段產生）；以 (id, userID) 落庫。
	SaveSummarySections(ctx context.Context, id, userID uuid.UUID, sections []SummarySection) (Meeting, error)
	// SetCompleted analyzing → completed，並記錄 processed_at。
	SetCompleted(ctx context.Context, id uuid.UUID) (Meeting, error)
	// SetFailed 處理中任一狀態 → failed，記錄 error_message。
	SetFailed(ctx context.Context, id uuid.UUID, errorMessage string) (Meeting, error)
	// ListUnfinishedIDs 列出未完成（pending/transcribing/analyzing）會議，供復原掃描。
	ListUnfinishedIDs(ctx context.Context) ([]uuid.UUID, error)
	// ListForUser 列出本人會議（新→舊）；search 非空時以關鍵字過濾 title/transcript。
	ListForUser(ctx context.Context, userID uuid.UUID, search string) ([]Meeting, error)
}

// ScheduleParams 排程會議的輸入欄位。
type ScheduleParams struct {
	Title           string
	Scenario        Scenario
	Language        Language
	ScheduledAt     time.Time
	RemindBeforeMin int
}

// ScheduleRepository 排程會議專用窄介面（MeetingRepo 一併實作）。
type ScheduleRepository interface {
	CreateScheduled(ctx context.Context, userID uuid.UUID, p ScheduleParams) (Meeting, error)
	// UpdateSchedule 僅 scheduled 狀態且本人可改；會清除 reminded_at（重排提醒）。
	UpdateSchedule(ctx context.Context, id, userID uuid.UUID, p ScheduleParams) (Meeting, error)
}

// ManageRepository 會議管理專用窄介面（MeetingRepo 一併實作）。
type ManageRepository interface {
	// Rename 重新命名（任何狀態，本人限定）；不存在或非本人回 ErrNotFound。
	Rename(ctx context.Context, id, userID uuid.UUID, title string) (Meeting, error)
	// Delete 刪除會議（任何狀態，本人限定），回傳其音檔路徑供清理 GCS；關聯 artifacts/action_items/chunks 由 FK CASCADE 連帶刪除。不存在或非本人回 ErrNotFound。
	Delete(ctx context.Context, id, userID uuid.UUID) (string, error)
	// UpdateSpeakerNames 更新講者代號→顯示名對應（本人限定）；不存在或非本人回 ErrNotFound。
	UpdateSpeakerNames(ctx context.Context, id, userID uuid.UUID, names map[string]string) (Meeting, error)
	// UpdateTags 覆寫會議標籤（本人限定）；不存在或非本人回 ErrNotFound。
	UpdateTags(ctx context.Context, id, userID uuid.UUID, tags []string) (Meeting, error)
}

// ReminderRepository 提醒掃描專用窄介面（MeetingRepo 一併實作）。
type ReminderRepository interface {
	// ListDueReminders 到達提醒時間且未提醒過的排程會議（過期 1 小時以上不再提醒）。
	ListDueReminders(ctx context.Context) ([]Meeting, error)
	ClaimReminder(ctx context.Context, m Meeting) (*time.Time, error)
	ReleaseReminder(ctx context.Context, m Meeting, claimedAt time.Time) error
}

// HistoryEntry 只帶出追蹤決策用的摘要，不回傳音訊路徑或整份逐字稿。
type HistoryEntry struct {
	MeetingID string           `json:"meetingId"`
	Date      time.Time        `json:"date"`
	Title     string           `json:"title"`
	Summary   string           `json:"summary"`
	Sections  []SummarySection `json:"sections"`
	Pending   []string         `json:"pending"`
}
