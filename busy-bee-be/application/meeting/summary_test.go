package meeting

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	dm "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

type summaryStub struct {
	m                    dm.Meeting
	request              dm.RewriteInput
	generated            dm.SummaryDocument
	saved                dm.SummaryDocument
	changed, blocked     bool
	locks, writes, calls int
}

func (s *summaryStub) GetForUser(_ context.Context, id, uid uuid.UUID) (dm.Meeting, error) {
	if id != s.m.ID || uid != s.m.UserID {
		return dm.Meeting{}, dm.ErrNotFound
	}
	return s.m, nil
}
func (s *summaryStub) SummaryHistory(context.Context, uuid.UUID, uuid.UUID) ([]dm.SummaryVersion, error) {
	return []dm.SummaryVersion{{Document: dm.SummaryDocument{Summary: "舊版"}}}, nil
}
func (s *summaryStub) RewriteSummary(_ context.Context, in dm.RewriteInput) (dm.SummaryDocument, error) {
	s.request = in
	s.calls++
	return s.generated, nil
}
func (s *summaryStub) LockSummary(_ context.Context, id, uid uuid.UUID) (time.Time, error) {
	if id != s.m.ID || uid != s.m.UserID {
		return time.Time{}, dm.ErrNotFound
	}
	s.locks++
	if s.changed {
		return s.m.UpdatedAt.Add(time.Second), nil
	}
	return s.m.UpdatedAt, nil
}
func (s *summaryStub) ReplaceSummary(_ context.Context, id, uid uuid.UUID, rev time.Time, doc dm.SummaryDocument) (dm.Meeting, error) {
	if s.locks != 1 || s.blocked || !rev.Equal(s.m.UpdatedAt) || id != s.m.ID || uid != s.m.UserID {
		return dm.Meeting{}, dm.ErrStatusConflict
	}
	s.writes++
	s.saved = doc
	return s.m, nil
}
func summaryEnv() (*summaryStub, SummaryUC) {
	start := 0
	s := &summaryStub{m: dm.Meeting{ID: uuid.New(), UserID: uuid.New(), UpdatedAt: time.Now(), Status: dm.StatusCompleted,
		Summary: "原摘要", SummarySections: []dm.SummarySection{
			{Type: "topics", Title: "主題", Items: []dm.SummaryPoint{{Text: "保留第一點"}, {Text: "第二點"}}},
			{Type: "decisions", Title: "決議", Items: []dm.SummaryPoint{{Text: "手改內容", StartMs: &start}}},
		}, SummaryPins: []string{"decisions", dm.BriefPin}, TranscriptSegments: []dm.TranscriptSegment{{Text: "本週要驗收", StartMs: start}}}}
	s.generated = dm.SummaryDocument{Summary: "生成摘要", Sections: []dm.SummarySection{{Type: "topics", Title: "重點", Items: []dm.SummaryPoint{{Text: "驗收", StartMs: &start}}}}}
	return s, SummaryUC{Repo: s, AI: s, WithTx: func(_ context.Context, fn func(SummaryTx) error) error { return fn(s) }}
}
func summaryErr(t *testing.T, err error, code errcode.ErrCode) {
	t.Helper()
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Code != code {
		t.Fatalf("expected %v, got %v", code, err)
	}
}
func TestSummaryDraftKeepsPinsEvenWithoutAudio(t *testing.T) {
	s, uc := summaryEnv()
	got, err := uc.Draft(context.Background(), s.m.ID, s.m.UserID, SummaryPrompt{Revision: s.m.UpdatedAt, Instruction: "  列出期限 "})
	if err != nil || got.Summary != "原摘要" || len(got.Sections) != 2 || got.Sections[1].Items[0].Text != "手改內容" || got.Sections[0].Items[0].StartMs == nil || len(got.Pins) != 2 {
		t.Fatal(got, err)
	}
	if s.calls != 1 || s.locks != 0 || s.writes != 0 || !strings.Contains(s.request.Transcript, "[t=0]") || s.request.Instruction != "列出期限" {
		t.Fatal(s)
	}
}
func TestSummaryPointRewriteOnlyTouchesOnePoint(t *testing.T) {
	s, uc := summaryEnv()
	i, j, unknown := 0, 1, 87
	s.generated.Sections[0].Items[0].StartMs = &unknown
	got, err := uc.Draft(context.Background(), s.m.ID, s.m.UserID, SummaryPrompt{Revision: s.m.UpdatedAt, SectionIndex: &i, PointIndex: &j})
	if err != nil || got.Summary != "原摘要" || len(got.Sections) != 2 || got.Sections[0].Title != "主題" || got.Sections[0].Items[0].Text != "保留第一點" || got.Sections[0].Items[1].Text != "驗收" || got.Sections[0].Items[1].StartMs != nil || s.m.SummarySections[0].Items[1].Text != "第二點" {
		t.Fatal(got, err)
	}
	if s.request.Point == nil || s.request.Point.Text != "第二點" {
		t.Fatal("wrong point")
	}
}
func TestSummaryRejectsForeignStaleAndInvalidTargets(t *testing.T) {
	s, uc := summaryEnv()
	ctx := context.Background()
	other := uuid.New()
	rev := s.m.UpdatedAt
	if _, err := uc.History(ctx, s.m.ID, other); err == nil {
		t.Fatal("foreign history")
	}
	_, err := uc.Draft(ctx, s.m.ID, other, SummaryPrompt{Revision: rev})
	summaryErr(t, err, errcode.NotFound)
	_, err = uc.Save(ctx, s.m.ID, other, rev, dm.SummaryDocument{Summary: "x", Sections: []dm.SummarySection{}, Pins: []string{}})
	summaryErr(t, err, errcode.NotFound)
	_, err = uc.Draft(ctx, s.m.ID, s.m.UserID, SummaryPrompt{Revision: rev.Add(time.Second)})
	summaryErr(t, err, errcode.Conflict)
	n, p, invalid := 0, 1, -1
	for _, in := range []SummaryPrompt{{SectionIndex: &p}, {SectionIndex: &invalid}, {PointIndex: &n}, {SectionIndex: &n, PointIndex: &invalid}, {Instruction: strings.Repeat("字", 2001)}} {
		in.Revision = rev
		_, err = uc.Draft(ctx, s.m.ID, s.m.UserID, in)
		summaryErr(t, err, errcode.Param)
	}
	if s.calls != 0 || s.locks != 0 {
		t.Fatal("unexpected work")
	}
}
func TestSummarySaveChecksRevisionInsideTransaction(t *testing.T) {
	for _, mode := range []string{"ok", "changed", "correction"} {
		t.Run(mode, func(t *testing.T) {
			s, uc := summaryEnv()
			s.changed = mode == "changed"
			s.blocked = mode == "correction"
			d := s.generated
			d.Pins = []string{}
			_, err := uc.Save(context.Background(), s.m.ID, s.m.UserID, s.m.UpdatedAt, d)
			if mode == "ok" {
				if err != nil || s.writes != 1 || s.saved.Summary != d.Summary {
					t.Fatal(err, s.writes)
				}
			} else {
				summaryErr(t, err, errcode.Conflict)
				if s.writes != 0 {
					t.Fatal("stale save")
				}
			}
		})
	}
}
func TestSummaryHistoryAndInvalidDraft(t *testing.T) {
	s, uc := summaryEnv()
	versions, err := uc.History(context.Background(), s.m.ID, s.m.UserID)
	if err != nil || len(versions) != 1 || versions[0].Document.Pins == nil || versions[0].Document.Sections == nil {
		t.Fatal(versions, err)
	}
	i := 0
	s.generated.Sections[0].Type = "unrelated"
	_, err = uc.Draft(context.Background(), s.m.ID, s.m.UserID, SummaryPrompt{SectionIndex: &i, Revision: s.m.UpdatedAt})
	summaryErr(t, err, errcode.Internal)
	if s.writes != 0 {
		t.Fatal("invalid draft committed")
	}
}
