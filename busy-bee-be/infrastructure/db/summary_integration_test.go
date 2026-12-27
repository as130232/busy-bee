//go:build integration

package db

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

func TestSummaryHistoryRoundTrip(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	owner, other := testUser(t, pool), testUser(t, pool)
	orig := completedMeeting(t, pool, owner.ID, "手動標題", "手動逐字稿")
	repo := NewMeetingRepo(pool)
	items := NewActionItemRepo(pool)
	item, err := items.InsertManual(ctx, orig.ID, owner.ID, "手動待辦", "小明")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = items.SetDone(ctx, item.ID, owner.ID, true); err != nil {
		t.Fatal(err)
	}
	first, err := repo.SaveSummary(ctx, orig.ID, owner.ID, "第一版")
	if err != nil {
		t.Fatal(err)
	}
	current := first
	save := func(m meeting.Meeting, d meeting.SummaryDocument) error {
		return WithMeetingTx(ctx, pool, func(tx *MeetingRepo) error {
			if _, e := tx.LockSummary(ctx, m.ID, m.UserID); e != nil {
				return e
			}
			next, e := tx.ReplaceSummary(ctx, m.ID, m.UserID, m.UpdatedAt, d)
			if e == nil {
				current = next
			}
			return e
		})
	}
	for i := 1; i <= 22; i++ {
		d := meeting.SummaryDocument{Summary: fmt.Sprintf("編輯 %d", i), Sections: []meeting.SummarySection{}, Pins: []string{meeting.BriefPin}}
		if err = save(current, d); err != nil {
			t.Fatal(err)
		}
	}
	if err = save(first, meeting.SummaryDocument{Summary: "過期寫入", Sections: []meeting.SummarySection{}, Pins: []string{}}); !errors.Is(err, meeting.ErrStatusConflict) {
		t.Fatal("stale write", err)
	}
	history, err := repo.SummaryHistory(ctx, orig.ID, owner.ID)
	if err != nil || len(history) != 20 || history[0].Document.Summary != "編輯 21" || len(history[0].Document.Pins) != 1 {
		t.Fatal("history", err, len(history))
	}
	if rows, err := repo.SummaryHistory(ctx, orig.ID, other.ID); err != nil || len(rows) != 0 {
		t.Fatal("foreign history", err)
	}
	if err = save(current, history[0].Document); err != nil || current.Summary != "編輯 21" || current.Transcript != "手動逐字稿" || current.Title != "手動標題" {
		t.Fatal("restore", err)
	}
	got, err := items.ListByMeeting(ctx, orig.ID)
	if err != nil || len(got) != 1 || !got[0].Done || got[0].ID != item.ID || got[0].Description != "手動待辦" {
		t.Fatal("action items changed", err)
	}
	if _, err = repo.Delete(ctx, orig.ID, owner.ID); err != nil {
		t.Fatal(err)
	}
	if rows, err := repo.SummaryHistory(ctx, orig.ID, owner.ID); err != nil || len(rows) != 0 {
		t.Fatal("cascade", err)
	}
}

func TestUsageOwnerAndMonth(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	owner, other := testUser(t, pool), testUser(t, pool)
	r := NewUserRepo(pool)
	for range 2 {
		if err := r.RecordGeneration(ctx, owner.ID.String(), "2026-12", user.ModelUsage{Model: "flash", InputTokens: 12, OutputTokens: 8}); err != nil {
			t.Fatal(err)
		}
	}
	for _, tc := range []struct {
		id, month string
		count     int
	}{{owner.ID.String(), "2026-12", 1}, {other.ID.String(), "2026-12", 0}, {owner.ID.String(), "2027-01", 0}} {
		got, err := r.ListGeneration(ctx, tc.id, tc.month)
		if err != nil || len(got) != tc.count {
			t.Fatal(got, err)
		}
		if tc.count == 1 && (got[0].InputTokens != 24 || got[0].OutputTokens != 16 || got[0].Requests != 2) {
			t.Fatal(got)
		}
	}
}
