package qa

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	appsearch "github.com/as130232/busy-bee/busy-bee-be/application/search"
	domainmeeting "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	domainsearch "github.com/as130232/busy-bee/busy-bee-be/domain/search"
	domainuser "github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

type fakeEmbedder struct{}

func (fakeEmbedder) Embed(context.Context, string) ([]float32, error) { return []float32{0.1}, nil }

type fakeRetriever struct{ chunks []domainsearch.RetrievedChunk }

func (r fakeRetriever) SearchSimilarForQA(context.Context, uuid.UUID, []float32, int, []uuid.UUID) ([]domainsearch.RetrievedChunk, error) {
	return r.chunks, nil
}

type fakeCatalog struct {
	segments map[uuid.UUID][]domainmeeting.TranscriptSegment
	meetings []domainmeeting.Meeting
}

func (c fakeCatalog) ListQASegments(context.Context, uuid.UUID, []uuid.UUID) (map[uuid.UUID][]domainmeeting.TranscriptSegment, error) {
	return c.segments, nil
}

func (c fakeCatalog) ListQACatalog(context.Context, uuid.UUID, []uuid.UUID, int32) ([]domainmeeting.Meeting, error) {
	return c.meetings, nil
}

type fakeAnswerer struct{}

func (fakeAnswerer) Answer(context.Context, string, []string, []domainsearch.QASource, []domainsearch.MeetingBrief) (string, error) {
	return "定價採基本盤加人頭 [1]。", nil
}

var testUserID = uuid.New()

func testRouter(chunks []domainsearch.RetrievedChunk) *gin.Engine {
	gin.SetMode(gin.TestMode)
	uc := appsearch.NewQAUC(fakeEmbedder{}, fakeRetriever{chunks: chunks}, fakeAnswerer{}, fakeCatalog{})
	h := NewHandler(uc)
	e := gin.New()
	inject := func(c *gin.Context) {
		c.Request = c.Request.WithContext(domainuser.WithID(c.Request.Context(), testUserID))
	}
	e.POST("/meetings/qa", inject, h.Ask)
	return e
}

func post(e *gin.Engine, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/meetings/qa", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	e.ServeHTTP(w, req)
	return w
}

func TestAsk_ReturnsAnswerAndSources(t *testing.T) {
	e := testRouter([]domainsearch.RetrievedChunk{
		{MeetingID: uuid.New(), Title: "定價會議", Content: "採用基本盤加人頭計價", Score: 0.9},
	})
	w := post(e, `{"question":"定價策略是什麼？"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
	}
	var resp struct {
		Data answerResponse `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if resp.Data.Answer == "" || resp.Data.NoMatch {
		t.Errorf("expected answer, got %+v", resp.Data)
	}
	if len(resp.Data.Sources) != 1 || resp.Data.Sources[0].Index != 1 {
		t.Errorf("expected 1 source with index 1, got %+v", resp.Data.Sources)
	}
}

func TestAsk_NoMatch_WhenNoRelevantChunks(t *testing.T) {
	e := testRouter(nil) // 檢索無結果
	w := post(e, `{"question":"無關問題"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"noMatch":true`) {
		t.Errorf("expected noMatch true, body = %s", w.Body.String())
	}
}

func TestAsk_EmptyQuestion400(t *testing.T) {
	e := testRouter(nil)
	w := post(e, `{"question":"   "}`)
	if w.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400", w.Code)
	}
}

func TestAsk_InvalidBody400(t *testing.T) {
	e := testRouter(nil)
	w := post(e, `not-json`)
	if w.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400", w.Code)
	}
}

func TestAsk_ScopeAndHistoryValidation(t *testing.T) {
	e := testRouter(nil)
	for _, fields := range []string{
		`"meetingIds":[]`, `"meetingIds":null`, `"meetingIds":["invalid"]`,
		`"meetingIds":[` + strings.Repeat(`"`+uuid.NewString()+`",`, 100) + `"` + uuid.NewString() + `"]`,
		`"history":["1","2","3","4","5"]`, `"history":["` + strings.Repeat("字", 1001) + `"]`,
	} {
		if w := post(e, `{"question":"追問",`+fields+`}`); w.Code != http.StatusBadRequest {
			t.Errorf("範圍或歷史不合法應拒絕，收到 %d", w.Code)
		}
	}
}

func TestAsk_ExcludesOutOfScopeSources(t *testing.T) {
	e := testRouter([]domainsearch.RetrievedChunk{{MeetingID: uuid.New(), Score: 1, Content: "其他會議"}})
	w := post(e, `{"question":"追問","meetingIds":["`+uuid.NewString()+`"],"history":["舊問題"]}`)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"noMatch":true`) {
		t.Fatalf("限定範圍不命中時不得查全部會議：%s", w.Body.String())
	}
}

func TestSource_ZeroTimestamp(t *testing.T) {
	zero := 0
	r := toAnswerResponse(domainsearch.QAResult{Sources: []domainsearch.QASource{{StartMs: &zero}, {}}})
	b, err := json.Marshal(r)
	if err != nil || strings.Count(string(b), `"startMs":0`) != 1 {
		t.Fatal(string(b), err)
	}
}
