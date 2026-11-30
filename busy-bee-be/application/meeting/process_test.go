package meeting

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	domainactionitem "github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
	domainartifact "github.com/as130232/busy-bee/busy-bee-be/domain/artifact"
	domainmeeting "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	domainmc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
)

// processFakeRepo 模擬 repo 狀態流轉，記錄呼叫軌跡。
type processFakeRepo struct {
	meeting       domainmeeting.Meeting
	getForUserErr error // 非 nil 時 GetForUser 回此錯誤（模擬非本人 / 不存在）
	transitions   []string
	savedText     string
	savedSegments []domainmeeting.TranscriptSegment
	savedSummary  string
	savedSections []domainmeeting.SummarySection
	savedDuration int
	completedCall bool
	failedMessage string
}

func (f *processFakeRepo) Create(_ context.Context, m domainmeeting.Meeting) (domainmeeting.Meeting, error) {
	return m, nil
}
func (f *processFakeRepo) GetForUser(_ context.Context, _, _ uuid.UUID) (domainmeeting.Meeting, error) {
	if f.getForUserErr != nil {
		return domainmeeting.Meeting{}, f.getForUserErr
	}
	return f.meeting, nil
}
func (f *processFakeRepo) Get(_ context.Context, _ uuid.UUID) (domainmeeting.Meeting, error) {
	return f.meeting, nil
}
func (f *processFakeRepo) UpdateStatus(_ context.Context, _ uuid.UUID, from, to domainmeeting.Status) (domainmeeting.Meeting, error) {
	if f.meeting.Status != from {
		return domainmeeting.Meeting{}, domainmeeting.ErrStatusConflict
	}
	f.transitions = append(f.transitions, string(from)+"->"+string(to))
	f.meeting.Status = to
	return f.meeting, nil
}
func (f *processFakeRepo) SaveTranscript(_ context.Context, _, _ uuid.UUID, text string, segments []domainmeeting.TranscriptSegment, duration int) (domainmeeting.Meeting, error) {
	f.savedText, f.savedSegments, f.savedDuration = text, segments, duration
	f.meeting.Transcript = text
	f.meeting.TranscriptSegments = segments
	f.meeting.DurationSeconds = duration
	return f.meeting, nil
}
func (f *processFakeRepo) SaveSummary(_ context.Context, _, _ uuid.UUID, summary string) (domainmeeting.Meeting, error) {
	f.savedSummary = summary
	f.meeting.Summary = summary
	return f.meeting, nil
}
func (f *processFakeRepo) SaveSummarySections(_ context.Context, _, _ uuid.UUID, sections []domainmeeting.SummarySection) (domainmeeting.Meeting, error) {
	f.savedSections = sections
	f.meeting.SummarySections = sections
	return f.meeting, nil
}
func (f *processFakeRepo) SetCompleted(_ context.Context, _ uuid.UUID) (domainmeeting.Meeting, error) {
	if f.meeting.Status != domainmeeting.StatusAnalyzing {
		return domainmeeting.Meeting{}, domainmeeting.ErrStatusConflict
	}
	f.completedCall = true
	f.meeting.Status = domainmeeting.StatusCompleted
	return f.meeting, nil
}
func (f *processFakeRepo) SetFailed(_ context.Context, _ uuid.UUID, msg string) (domainmeeting.Meeting, error) {
	f.failedMessage = msg
	f.meeting.Status = domainmeeting.StatusFailed
	f.meeting.ErrorMessage = msg
	return f.meeting, nil
}

type processFakeStorage struct {
	content     string
	downloaded  string
	downloadErr error
	// 匯入抓取測試用：existsFalse 讓 Exists 回 false（觸發抓取）；uploaded 記錄是否呼叫 Upload。
	existsFalse bool
	uploaded    bool
}

func (f *processFakeStorage) SignedUploadURL(_ context.Context, _, _ string, _ int64) (domainmeeting.UploadTarget, error) {
	return domainmeeting.UploadTarget{}, nil
}
func (f *processFakeStorage) Upload(_ context.Context, _ string, _ io.Reader, _ string) error {
	f.uploaded = true
	return nil
}
func (f *processFakeStorage) SignedDownloadURL(_ context.Context, _ string) (string, error) {
	return "https://signed-download", nil
}
func (f *processFakeStorage) Delete(_ context.Context, _ string) error { return nil }
func (f *processFakeStorage) Exists(_ context.Context, _ string) (bool, error) {
	return !f.existsFalse, nil
}
func (f *processFakeStorage) Download(_ context.Context, path string) (io.ReadCloser, int64, error) {
	f.downloaded = path
	if f.downloadErr != nil {
		return nil, 0, f.downloadErr
	}
	return io.NopCloser(strings.NewReader(f.content)), int64(len(f.content)), nil
}

type fakeSTT struct {
	result      domainmeeting.TranscribeResult
	err         error
	called      bool
	gotFilename string
	gotLanguage domainmeeting.Language
	gotKeyterms []string
}

func (f *fakeSTT) Transcribe(_ context.Context, _ io.Reader, _ int64, filename string, language domainmeeting.Language, keyterms []string) (domainmeeting.TranscribeResult, error) {
	f.called = true
	f.gotFilename = filename
	f.gotLanguage = language
	f.gotKeyterms = keyterms
	return f.result, f.err
}

func newProcessMeeting(status domainmeeting.Status, transcript string) domainmeeting.Meeting {
	return domainmeeting.Meeting{
		ID:           uuid.New(),
		UserID:       uuid.New(),
		Status:       status,
		Transcript:   transcript,
		AudioGCSPath: "audio/u/m.webm",
	}
}

type fakeNotifier struct {
	mu     sync.Mutex
	events []domainmeeting.StatusEvent
}

func (f *fakeNotifier) NotifyStatus(_ context.Context, e domainmeeting.StatusEvent) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.events = append(f.events, e)
}

func (f *fakeNotifier) statuses() []domainmeeting.Status {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]domainmeeting.Status, len(f.events))
	for i, e := range f.events {
		out[i] = e.Status
	}
	return out
}

func TestProcess_FullPipelineFromPending(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	st := &processFakeStorage{content: "audio-bytes"}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "會議逐字稿", DurationSeconds: 65}}
	uc := newTestProcessUC(repo, st, stt, &fakeNotifier{})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}

	wantTransitions := []string{"pending->transcribing", "transcribing->analyzing"}
	if len(repo.transitions) != 2 || repo.transitions[0] != wantTransitions[0] || repo.transitions[1] != wantTransitions[1] {
		t.Errorf("transitions = %v, want %v", repo.transitions, wantTransitions)
	}
	if repo.savedText != "會議逐字稿" || repo.savedDuration != 65 {
		t.Errorf("saved transcript = %q dur=%d", repo.savedText, repo.savedDuration)
	}
	if !repo.completedCall {
		t.Error("SetCompleted not called")
	}
	if stt.gotFilename != "m.webm" {
		t.Errorf("stt filename = %q, want m.webm (base of gcs path)", stt.gotFilename)
	}
}

func TestProcess_TranscribeForwardsLanguage(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	repo.meeting.Language = domainmeeting.LanguageEnUS
	st := &processFakeStorage{content: "audio-bytes"}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "hello", DurationSeconds: 3}}
	uc := newTestProcessUC(repo, st, stt, &fakeNotifier{})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if stt.gotLanguage != domainmeeting.LanguageEnUS {
		t.Errorf("stt language = %q, want en-US", stt.gotLanguage)
	}
}

func TestProcess_CompletedIsIdempotentNoop(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusCompleted, "done")}
	stt := &fakeSTT{}
	uc := newTestProcessUC(repo, &processFakeStorage{}, stt, &fakeNotifier{})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() on completed = %v, want nil", err)
	}
	if stt.called {
		t.Error("STT should not run for completed meeting")
	}
	if len(repo.transitions) != 0 {
		t.Errorf("transitions = %v, want none", repo.transitions)
	}
}

func TestProcess_RetrySkipsSTTWhenTranscriptExists(t *testing.T) {
	// 模擬上次跑到一半失敗重試：已在 transcribing 且 transcript 已存在
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "既有逐字稿")}
	stt := &fakeSTT{}
	uc := newTestProcessUC(repo, &processFakeStorage{}, stt, &fakeNotifier{})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if stt.called {
		t.Error("STT re-run despite existing transcript (breaks idempotency / double-billing)")
	}
	if !repo.completedCall {
		t.Error("pipeline should continue to completion")
	}
}

func TestProcess_STTErrorPropagates(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	boom := errors.New("groq 500")
	uc := newTestProcessUC(repo, &processFakeStorage{content: "x"}, &fakeSTT{err: boom}, &fakeNotifier{})

	err := uc.Execute(context.Background(), repo.meeting.ID)
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want stt error propagated for asynq retry", err)
	}
	if repo.failedMessage != "" {
		t.Error("UC should not mark failed itself; that is the worker's last-retry decision")
	}
}

func TestProcess_ScheduledNotReady(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusScheduled, "")}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, &fakeNotifier{})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err == nil {
		t.Fatal("Execute() on scheduled meeting should error (audio not confirmed)")
	}
}

func TestMarkFailed_RecordsMessage(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "")}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, &fakeNotifier{})

	uc.MarkFailed(context.Background(), repo.meeting.ID, errors.New("groq unreachable"))

	if repo.failedMessage == "" {
		t.Fatal("SetFailed not called")
	}
}

// STT 轉不出任何文字（多為整段靜音）：重試不會改變結果，標為不可重試並給可行動的訊息。
func TestProcess_EmptyTranscriptIsNonRetryableNoSpeech(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	st := &processFakeStorage{content: "audio"}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "  ", DurationSeconds: 92}}
	uc := newTestProcessUC(repo, st, stt, &fakeNotifier{})

	err := uc.Execute(context.Background(), repo.meeting.ID)
	if !errors.Is(err, domainmeeting.ErrNoSpeech) {
		t.Fatalf("err = %v, want ErrNoSpeech", err)
	}
	if !domainmeeting.IsNonRetryable(err) {
		t.Error("empty transcript should be non-retryable")
	}
}

func TestMarkFailed_NoSpeechHasSpecificMessage(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "")}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, &fakeNotifier{})

	uc.MarkFailed(context.Background(), repo.meeting.ID, domainmeeting.NonRetryable(domainmeeting.ErrNoSpeech))

	if !strings.Contains(repo.failedMessage, "沒有偵測到說話聲") {
		t.Errorf("failedMessage = %q, want no-speech hint", repo.failedMessage)
	}
}

func TestMarkFailed_UnreadableAudioHasSpecificMessage(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "")}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, &fakeNotifier{})

	cause := fmt.Errorf("process transcribe: %w", domainmeeting.NonRetryable(domainmeeting.ErrUnreadableAudio))
	uc.MarkFailed(context.Background(), repo.meeting.ID, cause)

	if !strings.Contains(repo.failedMessage, "音檔沒有錄到聲音或已損毀") {
		t.Errorf("failedMessage = %q, want unreadable-audio hint", repo.failedMessage)
	}
}

// error_message 會經 API / WS 回給前端，禁止含外部錯誤原文（資料安全規範）。
func TestMarkFailed_DoesNotExposeRawCause(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "")}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, &fakeNotifier{})

	rawCause := errors.New(`process transcribe: groq status 500: {"error":{"message":"internal","url":"https://api.groq.com/openai/v1/audio"}}`)
	uc.MarkFailed(context.Background(), repo.meeting.ID, rawCause)

	if strings.Contains(repo.failedMessage, "groq") || strings.Contains(repo.failedMessage, "api.groq.com") {
		t.Errorf("error_message 不得含外部錯誤原文, got %q", repo.failedMessage)
	}
	if repo.failedMessage == "" {
		t.Fatal("SetFailed not called")
	}
}

func (f *processFakeRepo) ListUnfinishedIDs(_ context.Context) ([]uuid.UUID, error) {
	return nil, nil
}

func TestProcess_EmitsStatusEvents(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	st := &processFakeStorage{content: "audio"}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "t", DurationSeconds: 5}}
	n := &fakeNotifier{}
	uc := newTestProcessUC(repo, st, stt, n)

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}

	want := []domainmeeting.Status{
		domainmeeting.StatusTranscribing,
		domainmeeting.StatusAnalyzing,
		domainmeeting.StatusCompleted,
	}
	got := n.statuses()
	if len(got) != len(want) {
		t.Fatalf("events = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("event[%d] = %s, want %s", i, got[i], want[i])
		}
	}
	if n.events[0].UserID != repo.meeting.UserID {
		t.Error("event missing UserID (hub 需要它路由到正確用戶)")
	}
}

func TestMarkFailed_EmitsFailedEvent(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusTranscribing, "")}
	n := &fakeNotifier{}
	uc := newTestProcessUC(repo, &processFakeStorage{}, &fakeSTT{}, n)

	uc.MarkFailed(context.Background(), repo.meeting.ID, errors.New("boom"))

	got := n.statuses()
	if len(got) != 1 || got[0] != domainmeeting.StatusFailed {
		t.Fatalf("events = %v, want [failed]", got)
	}
	if n.events[0].ErrorMessage == "" {
		t.Error("failed event should carry error message")
	}
}

// --- Phase 9：analyzing 階段 fakes 與測試 ---

type fakeArtifactRepo struct {
	mu         sync.Mutex
	existing   []domainartifact.Artifact
	saved      map[domainartifact.Type]string
	listCalled bool
}

func (f *fakeArtifactRepo) Upsert(_ context.Context, meetingID uuid.UUID, t domainartifact.Type, content string) (domainartifact.Artifact, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.saved == nil {
		f.saved = make(map[domainartifact.Type]string)
	}
	f.saved[t] = content
	return domainartifact.Artifact{MeetingID: meetingID, Type: t, Content: content}, nil
}

func (f *fakeArtifactRepo) ListByMeeting(_ context.Context, _ uuid.UUID) ([]domainartifact.Artifact, error) {
	f.mu.Lock()
	f.listCalled = true
	f.mu.Unlock()
	return f.existing, nil
}

// fakeSummarizer 記錄呼叫次數與收到的情境，回傳預設區塊（與 AI 標籤）。
type fakeSummarizer struct {
	sections      []domainmeeting.SummarySection
	tags          []string
	title         string
	err           error
	called        int
	gotScenario   domainmeeting.Scenario
	gotBackground string
}

func (f *fakeSummarizer) Summarize(_ context.Context, _ string, scenario domainmeeting.Scenario, background string) (domainmeeting.SummaryResult, error) {
	f.called++
	f.gotScenario = scenario
	f.gotBackground = background
	return domainmeeting.SummaryResult{Sections: f.sections, Tags: f.tags, Title: f.title}, f.err
}

type fakeTagWriter struct{ tags []string }

func (f *fakeTagWriter) UpdateTags(_ context.Context, id, _ uuid.UUID, tags []string) (domainmeeting.Meeting, error) {
	f.tags = tags
	return domainmeeting.Meeting{ID: id, Tags: tags}, nil
}

// AI 自動標籤：分析階段把 Summarize 回的 tags 清洗（去重/去空白）後寫入。
func TestAnalyze_WritesAITags(t *testing.T) {
	repo := &processFakeRepo{}
	fs := &fakeSummarizer{sections: defaultSections(), tags: []string{"台灣美食", "台灣美食", " 網紅 ", ""}}
	ftw := &fakeTagWriter{}
	uc := NewProcessUC(ProcessDeps{Meetings: repo, Summarizer: fs, TagWriter: ftw})

	if err := uc.generateSummarySections(context.Background(),
		domainmeeting.Meeting{ID: uuid.New(), UserID: uuid.New()}); err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(ftw.tags) != 2 || ftw.tags[0] != "台灣美食" || ftw.tags[1] != "網紅" {
		t.Errorf("auto tags = %#v, want [台灣美食 網紅]", ftw.tags)
	}
}

// AI 自動標題：一般上傳/錄音以 Summarize 回的 title 改名；匯入（有 SourceURL）不覆蓋來源標題；空標題不改名。
func TestAnalyze_AutoTitle(t *testing.T) {
	cases := []struct {
		name      string
		aiTitle   string
		sourceURL string
		want      string // 空字串代表不應呼叫 Rename
	}{
		{name: "upload renamed", aiTitle: "  「發版流程與 API 相容規範」\n", want: "發版流程與 API 相容規範"},
		{name: "import keeps source title", aiTitle: "發版流程", sourceURL: "https://youtu.be/x"},
		{name: "empty title skipped", aiTitle: "  "},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fs := &fakeSummarizer{sections: defaultSections(), title: tc.aiTitle}
			rnm := &fetchFakeRenamer{}
			uc := NewProcessUC(ProcessDeps{Meetings: &processFakeRepo{}, Summarizer: fs, Renamer: rnm})
			m := domainmeeting.Meeting{ID: uuid.New(), UserID: uuid.New(), Title: "會議錄音 2026-11-30 14:05", SourceURL: tc.sourceURL}
			if err := uc.generateSummarySections(context.Background(), m); err != nil {
				t.Fatalf("unexpected err: %v", err)
			}
			if rnm.newTitle != tc.want {
				t.Errorf("renamed to %q, want %q", rnm.newTitle, tc.want)
			}
		})
	}
}

// 改名失敗為 best-effort：不影響分析階段結果。
func TestAnalyze_AutoTitleRenameErrorIgnored(t *testing.T) {
	fs := &fakeSummarizer{sections: defaultSections(), title: "發版流程"}
	uc := NewProcessUC(ProcessDeps{Meetings: &processFakeRepo{}, Summarizer: fs, Renamer: failingRenamer{}})
	if err := uc.generateSummarySections(context.Background(), domainmeeting.Meeting{ID: uuid.New(), UserID: uuid.New()}); err != nil {
		t.Fatalf("rename failure must not propagate: %v", err)
	}
}

type failingRenamer struct{}

func (failingRenamer) Rename(context.Context, uuid.UUID, uuid.UUID, string) (domainmeeting.Meeting, error) {
	return domainmeeting.Meeting{}, errors.New("db down")
}

func TestCleanAutoTitle(t *testing.T) {
	cases := map[string]string{
		"  發版流程\n與規範 ":          "發版流程 與規範",
		"「週末旅遊」":                "週末旅遊",
		"\"Go 面試\"":             "Go 面試",
		"":                      "",
		strings.Repeat("字", 50): strings.Repeat("字", 40),
	}
	for in, want := range cases {
		if got := cleanAutoTitle(in); got != want {
			t.Errorf("cleanAutoTitle(%q) = %q, want %q", in, got, want)
		}
	}
}

// defaultSections 供未特別指定的測試使用，確保 SaveSummarySections 有被觸發。
func defaultSections() []domainmeeting.SummarySection {
	return []domainmeeting.SummarySection{{Type: "summary", Title: "摘要", Items: []domainmeeting.SummaryPoint{{Text: "重點"}}}}
}

func newTestProcessUC(repo *processFakeRepo, st *processFakeStorage, stt *fakeSTT, n *fakeNotifier) *ProcessUC {
	return NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: st, STT: stt,
		Artifacts: &fakeArtifactRepo{}, Summarizer: &fakeSummarizer{sections: defaultSections()}, Notifier: n,
		Extractor: &fakeExtractor{}, Saver: &fakeSaver{},
	})
}

// fakeSaver 記錄 SaveExtraction 的呼叫與參數（取代原本分開的 delete/insert/marker 落庫）。
type fakeSaver struct {
	mu         sync.Mutex
	called     bool
	summary    string
	items      []domainactionitem.Extracted
	markerType domainartifact.Type
	markerJSON string
	err        error
}

func (f *fakeSaver) SaveExtraction(_ context.Context, _, _ uuid.UUID, summary string, items []domainactionitem.Extracted, markerType domainartifact.Type, markerJSON string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.called = true
	f.summary, f.items, f.markerType, f.markerJSON = summary, items, markerType, markerJSON
	return f.err
}

// --- Phase 13：行動項抽取 fakes 與測試 ---

type fakeActionItemRepo struct {
	mu           sync.Mutex
	inserted     []domainactionitem.Extracted
	deleteCalled bool
}

func (f *fakeActionItemRepo) Insert(_ context.Context, meetingID, userID uuid.UUID, item domainactionitem.Extracted, _ int) (domainactionitem.ActionItem, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.inserted = append(f.inserted, item)
	return domainactionitem.ActionItem{MeetingID: meetingID, UserID: userID, Description: item.Description}, nil
}

func (f *fakeActionItemRepo) InsertManual(_ context.Context, _, _ uuid.UUID, _, _ string) (domainactionitem.ActionItem, error) {
	return domainactionitem.ActionItem{}, nil
}

func (f *fakeActionItemRepo) UpdateDescription(_ context.Context, _, _ uuid.UUID, _ string) (domainactionitem.ActionItem, error) {
	return domainactionitem.ActionItem{}, nil
}

func (f *fakeActionItemRepo) Delete(_ context.Context, _, _ uuid.UUID) error {
	return nil
}

func (f *fakeActionItemRepo) DeleteForMeeting(_ context.Context, _ uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.deleteCalled = true
	return nil
}

func (f *fakeActionItemRepo) ListByMeeting(_ context.Context, _ uuid.UUID) ([]domainactionitem.ActionItem, error) {
	return nil, nil
}

func (f *fakeActionItemRepo) ListPendingForUser(_ context.Context, _ uuid.UUID) ([]domainactionitem.PendingItem, error) {
	return nil, nil
}

func (f *fakeActionItemRepo) SetDone(_ context.Context, _, _ uuid.UUID, _ bool) (domainactionitem.ActionItem, error) {
	return domainactionitem.ActionItem{}, nil
}

type fakeExtractor struct {
	items   []domainactionitem.Extracted
	summary string
	err     error
	called  int
	gotBg   string
}

func (f *fakeExtractor) Extract(_ context.Context, _ string, _ time.Time, background string) (domainactionitem.Extraction, error) {
	f.called++
	f.gotBg = background
	return domainactionitem.Extraction{Summary: f.summary, Items: f.items}, f.err
}

func (f *fakeExtractor) ExtractExcluding(ctx context.Context, tr string, now time.Time, _ []string, background string) (domainactionitem.Extraction, error) {
	return f.Extract(ctx, tr, now, background)
}

const artifactTypeActionItemsTest = domainartifact.Type("action_items")

func TestProcess_ExtractsActionItems(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "逐字稿內容")}
	saver := &fakeSaver{}
	ext := &fakeExtractor{items: []domainactionitem.Extracted{{Description: "做 A"}, {Description: "做 B"}}}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: &fakeSummarizer{sections: defaultSections()}, Notifier: &fakeNotifier{},
		Extractor: ext, Saver: saver,
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if ext.called != 1 {
		t.Errorf("extractor called %d times, want 1", ext.called)
	}
	if !saver.called {
		t.Error("SaveExtraction should be called (atomic delete+insert+marker)")
	}
	if len(saver.items) != 2 {
		t.Errorf("saved %d items, want 2", len(saver.items))
	}
	if saver.markerType != artifactTypeActionItemsTest || saver.markerJSON == "" {
		t.Errorf("marker = (%q, %q), want action_items marker with JSON", saver.markerType, saver.markerJSON)
	}
	if !repo.completedCall {
		t.Error("pipeline should complete")
	}
}

func TestProcess_ActionItemsIdempotentWhenMarkerExists(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "t")}
	arts := &fakeArtifactRepo{existing: []domainartifact.Artifact{
		{Type: domainartifact.TypePRD}, {Type: domainartifact.TypeTechSpec}, {Type: artifactTypeActionItemsTest},
	}}
	saver := &fakeSaver{}
	ext := &fakeExtractor{}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: arts, Summarizer: &fakeSummarizer{sections: defaultSections()}, Notifier: &fakeNotifier{},
		Extractor: ext, Saver: saver,
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if ext.called != 0 {
		t.Errorf("extractor called %d times, want 0 (already extracted)", ext.called)
	}
	if saver.called {
		t.Error("SaveExtraction should not be called when marker already exists")
	}
}

func TestProcess_ActionItemsEmptyStillMarks(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "t")}
	saver := &fakeSaver{}
	ext := &fakeExtractor{items: nil} // 會議無行動項
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: &fakeSummarizer{sections: defaultSections()}, Notifier: &fakeNotifier{},
		Extractor: ext, Saver: saver,
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if len(saver.items) != 0 {
		t.Errorf("saved %d items, want 0", len(saver.items))
	}
	if !saver.called || saver.markerJSON == "" {
		t.Error("marker should still be saved even with no items (avoid re-extraction on retry)")
	}
	if !repo.completedCall {
		t.Error("should complete")
	}
}

func TestProcess_ActionItemExtractErrorPropagates(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "t")}
	ext := &fakeExtractor{err: errors.New("gemini 500")}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: &fakeSummarizer{sections: defaultSections()}, Notifier: &fakeNotifier{},
		Extractor: ext, Saver: &fakeSaver{},
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err == nil {
		t.Fatal("Execute() should propagate extractor error for retry")
	}
	if repo.completedCall {
		t.Error("must not complete when extraction failed")
	}
}

func TestProcess_AnalyzingGeneratesSummarySections(t *testing.T) {
	// analyzing 階段依情境產生結構化摘要區塊。
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "閒聊逐字稿在此")}
	repo.meeting.Scenario = domainmeeting.ScenarioCasual
	sum := &fakeSummarizer{sections: []domainmeeting.SummarySection{
		{Type: "key_points", Title: "重點摘要", Items: []domainmeeting.SummaryPoint{{Text: "聊到旅遊"}}},
	}}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: sum, Notifier: &fakeNotifier{},
		Extractor: &fakeExtractor{}, Saver: &fakeSaver{},
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if sum.called != 1 {
		t.Errorf("summarizer called %d times, want 1", sum.called)
	}
	if sum.gotScenario != domainmeeting.ScenarioCasual {
		t.Errorf("summarizer scenario = %q, want casual", sum.gotScenario)
	}
	if len(repo.savedSections) != 1 || repo.savedSections[0].Type != "key_points" {
		t.Errorf("saved sections = %v, want the casual section", repo.savedSections)
	}
	if !repo.completedCall {
		t.Error("should complete after generation")
	}
}

func TestProcess_SummarySectionsIdempotentWhenExists(t *testing.T) {
	// retry 場景：已有 summary_sections 則跳過，不重複呼叫 LLM。
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "t")}
	repo.meeting.SummarySections = defaultSections()
	sum := &fakeSummarizer{sections: defaultSections()}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: sum, Notifier: &fakeNotifier{},
		Extractor: &fakeExtractor{}, Saver: &fakeSaver{},
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatalf("Execute() error = %v", err)
	}
	if sum.called != 0 {
		t.Errorf("summarizer called %d times, want 0 (already generated)", sum.called)
	}
}

func TestProcess_SummarizerErrorPropagatesWithoutCompletion(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusAnalyzing, "t")}
	sum := &fakeSummarizer{err: errors.New("gemini 429")}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{}, STT: &fakeSTT{},
		Artifacts: &fakeArtifactRepo{}, Summarizer: sum, Notifier: &fakeNotifier{},
		Extractor: &fakeExtractor{}, Saver: &fakeSaver{},
	})

	if err := uc.Execute(context.Background(), repo.meeting.ID); err == nil {
		t.Fatal("Execute() should propagate summarizer error for retry")
	}
	if repo.completedCall {
		t.Error("must not complete when generation failed")
	}
}

func (f *processFakeRepo) ListForUser(_ context.Context, _ uuid.UUID, _ string) ([]domainmeeting.Meeting, error) {
	return []domainmeeting.Meeting{f.meeting}, nil
}

// --- 匯入抓取階段（fetchStage）測試 ---

type fetchFakeFetcher struct {
	called bool
	title  string
	err    error
}

func (f *fetchFakeFetcher) Fetch(_ context.Context, _ string) (domainmeeting.FetchedAudio, error) {
	f.called = true
	if f.err != nil {
		return domainmeeting.FetchedAudio{}, f.err
	}
	return domainmeeting.FetchedAudio{
		Reader: io.NopCloser(strings.NewReader("audio-bytes")), Size: 11,
		ContentType: "audio/mp4", Title: f.title,
	}, nil
}

type fetchFakeRenamer struct{ newTitle string }

func (r *fetchFakeRenamer) Rename(_ context.Context, id, userID uuid.UUID, title string) (domainmeeting.Meeting, error) {
	r.newTitle = title
	return domainmeeting.Meeting{ID: id, UserID: userID, Title: title, Status: domainmeeting.StatusPending}, nil
}

func importMeeting(title string) domainmeeting.Meeting {
	return domainmeeting.Meeting{
		ID: uuid.New(), UserID: uuid.New(), Title: title,
		Status: domainmeeting.StatusPending, SourceURL: "https://youtu.be/x",
		AudioGCSPath: "audio/u/x.m4a",
	}
}

func TestFetchStage_FetchesUploadsRenames(t *testing.T) {
	st := &processFakeStorage{existsFalse: true}
	ftr := &fetchFakeFetcher{title: "YouTube 影片標題"}
	rnm := &fetchFakeRenamer{}
	uc := NewProcessUC(ProcessDeps{Storage: st, Fetcher: ftr, Renamer: rnm})

	out, err := uc.fetchStage(context.Background(), importMeeting(importPlaceholderTitle))
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if !ftr.called || !st.uploaded {
		t.Errorf("expected fetch+upload; fetched=%v uploaded=%v", ftr.called, st.uploaded)
	}
	if out.Title != "YouTube 影片標題" {
		t.Errorf("title = %q, want auto-renamed from source", out.Title)
	}
}

func TestFetchStage_SkipsWhenAudioExists(t *testing.T) {
	st := &processFakeStorage{existsFalse: false} // Exists → true（冪等：已抓過）
	ftr := &fetchFakeFetcher{title: "x"}
	uc := NewProcessUC(ProcessDeps{Storage: st, Fetcher: ftr, Renamer: &fetchFakeRenamer{}})

	out, err := uc.fetchStage(context.Background(), importMeeting(importPlaceholderTitle))
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if ftr.called || st.uploaded {
		t.Error("should skip fetch/upload when audio already exists (idempotent)")
	}
	if out.Title != importPlaceholderTitle {
		t.Errorf("title should be unchanged, got %q", out.Title)
	}
}

func TestFetchStage_KeepsUserTitle(t *testing.T) {
	st := &processFakeStorage{existsFalse: true}
	rnm := &fetchFakeRenamer{}
	uc := NewProcessUC(ProcessDeps{Storage: st, Fetcher: &fetchFakeFetcher{title: "影片標題"}, Renamer: rnm})

	out, err := uc.fetchStage(context.Background(), importMeeting("我自己取的標題"))
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if rnm.newTitle != "" {
		t.Errorf("should not rename when user set a title, but renamed to %q", rnm.newTitle)
	}
	if out.Title != "我自己取的標題" {
		t.Errorf("user title should be kept, got %q", out.Title)
	}
}

type fakeContextLister struct{ list []domainmc.Context }

func (f *fakeContextLister) List(context.Context, uuid.UUID, uuid.UUID) ([]domainmc.Context, error) {
	return f.list, nil
}

// 會前資料（F-LIVE）帶入會後流程：STT 術語、摘要與行動項的背景資料。
func TestProcess_UsesMeetingContexts(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "會議逐字稿", DurationSeconds: 65}}
	sum := &fakeSummarizer{sections: defaultSections()}
	ext := &fakeExtractor{}
	uc := NewProcessUC(ProcessDeps{
		Meetings: repo, Storage: &processFakeStorage{content: "a"}, STT: stt,
		Artifacts: &fakeArtifactRepo{}, Summarizer: sum, Notifier: &fakeNotifier{},
		Extractor: ext, Saver: &fakeSaver{},
		Contexts: &fakeContextLister{list: []domainmc.Context{{Title: "規格", Content: "Stage 驗證", Keyterms: []string{"Stage", "Jenkins"}}}},
	})
	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(stt.gotKeyterms, []string{"Stage", "Jenkins"}) {
		t.Errorf("stt keyterms = %v", stt.gotKeyterms)
	}
	if !strings.Contains(sum.gotBackground, "### 規格\nStage 驗證") || ext.gotBg != sum.gotBackground {
		t.Errorf("background summary=%q extract=%q", sum.gotBackground, ext.gotBg)
	}
}

func TestProcess_NoContextsMeansEmptyBackground(t *testing.T) {
	repo := &processFakeRepo{meeting: newProcessMeeting(domainmeeting.StatusPending, "")}
	stt := &fakeSTT{result: domainmeeting.TranscribeResult{Text: "會議逐字稿", DurationSeconds: 65}}
	uc := newTestProcessUC(repo, &processFakeStorage{content: "a"}, stt, &fakeNotifier{})
	if err := uc.Execute(context.Background(), repo.meeting.ID); err != nil {
		t.Fatal(err)
	}
	if len(stt.gotKeyterms) != 0 {
		t.Errorf("keyterms = %v, want none", stt.gotKeyterms)
	}
}
