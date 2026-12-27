//go:build integration

package db

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
)

func TestLibraryHistoryAndRetention(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	user, other := testUser(t, pool), testUser(t, pool)
	repo := NewMeetingRepo(pool)
	auto := AutoMetadata{Repo: repo}
	pid := uuid.NewString()
	l := mc.Library{Retention: "week", Terms: []mc.Term{}, Projects: []mc.Project{{ID: pid, Name: "測試", Terms: []mc.Term{}}}}
	saved, err := repo.SaveLibrary(ctx, user.ID.String(), l)
	if err != nil || saved.Version != 1 {
		t.Fatalf("initial save: %v", err)
	}
	if _, err = repo.SaveLibrary(ctx, user.ID.String(), l); !errors.Is(err, mc.ErrLibraryChanged) {
		t.Fatalf("stale write: %v", err)
	}
	if otherLib, err := repo.ReadLibrary(ctx, other.ID.String()); err != nil || len(otherLib.Projects) != 0 || otherLib.Retention != "keep" {
		t.Fatalf("other scope: %v", err)
	}
	m, err := repo.Create(ctx, meeting.Meeting{UserID: user.ID, Title: "初始", Status: meeting.StatusAnalyzing, AudioGCSPath: "audio/test.webm"})
	if err != nil {
		t.Fatal(err)
	}
	if err = repo.Assign(ctx, m.ID, other.ID, pid); !errors.Is(err, meeting.ErrNotFound) {
		t.Fatal("other owner assignment")
	}
	if err = repo.Assign(ctx, m.ID, user.ID, pid); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.Rename(ctx, m.ID, user.ID, "手動名稱"); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.UpdateTags(ctx, m.ID, user.ID, []string{}); err != nil {
		t.Fatal(err)
	}
	if _, err = auto.Rename(ctx, m.ID, user.ID, "AI 建議"); err != nil {
		t.Fatal(err)
	}
	if _, err = auto.UpdateTags(ctx, m.ID, user.ID, []string{"自動"}); err != nil {
		t.Fatal(err)
	}
	m, err = repo.SetCompleted(ctx, m.ID)
	if err != nil || m.Title != "手動名稱" || m.SuggestedTitle != "AI 建議" || len(m.Tags) > 0 || m.AudioExpiresAt == nil {
		t.Fatalf("manual metadata or expiry: %v", err)
	}
	if d := m.AudioExpiresAt.Sub(*m.ProcessedAt); d != 7*24*time.Hour {
		t.Fatalf("retention %s", d)
	}
	if rows, err := repo.History(ctx, user.ID, pid); err != nil || len(rows) != 1 || rows[0].Pending == nil {
		t.Fatalf("history: %v", err)
	}
	if rows, err := repo.History(ctx, other.ID, pid); err != nil || len(rows) != 0 {
		t.Fatalf("foreign history: %v", err)
	}
	saved.Projects = []mc.Project{}
	if _, err = repo.SaveLibrary(ctx, user.ID.String(), saved); err != nil {
		t.Fatal(err)
	}
	if project, err := repo.Project(ctx, m.ID, user.ID); err != nil || project != "" {
		t.Fatalf("removed project: %v", err)
	}
}

func TestDeletedLiveUsagePersists(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	user := testUser(t, pool)
	repo := NewMeetingRepo(pool)
	zone := time.FixedZone("Taipei", 8*60*60)
	for i := 0; i < 2; i++ {
		m, err := repo.CreateLive(ctx, meeting.Meeting{UserID: user.ID, Title: "不留錄音", AudioGCSPath: "audio/private.webm"})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := repo.AddLiveSeconds(ctx, m.ID, user.ID, 120); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.Delete(ctx, m.ID, user.ID); err != nil {
			t.Fatal(err)
		}
		d := m.LiveStartedAt.In(zone)
		total, err := repo.SumLiveSecondsSince(ctx, user.ID, time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, zone))
		if err != nil || total != int64(120*(i+1)) {
			t.Fatalf("usage: %d, %v", total, err)
		}
	}
}

func TestCleanStaleTemporaryOnly(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	user := testUser(t, pool)
	repo := NewMeetingRepo(pool)
	for _, tc := range []struct{ temporary, old bool }{{false, true}, {true, true}, {true, false}} {
		m, err := repo.CreateLive(ctx, meeting.Meeting{UserID: user.ID, Title: "測試", Temporary: tc.temporary})
		if err != nil {
			t.Fatal(err)
		}
		if tc.old {
			if _, err := pool.Exec(ctx, "UPDATE meetings SET updated_at=now()-interval '25 hours' WHERE id=$1 AND user_id=$2", m.ID, user.ID); err != nil {
				t.Fatal(err)
			}
		}
		if err := repo.CleanStaleTemporary(ctx); err != nil {
			t.Fatal(err)
		}
		_, err = repo.GetForUser(ctx, m.ID, user.ID)
		if tc.old && tc.temporary {
			if !errors.Is(err, meeting.ErrNotFound) {
				t.Fatal("expired temporary meeting kept")
			}
		} else if err != nil {
			t.Fatal(err)
		}
	}
}

func TestImportedTitleAndStaleProject(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	user := testUser(t, pool)
	repo := NewMeetingRepo(pool)
	m, err := repo.Create(ctx, meeting.Meeting{UserID: user.ID, Title: "匯入中…", Status: meeting.StatusPending, SourceURL: "https://example.invalid/audio"})
	if err != nil {
		t.Fatal(err)
	}
	auto := AutoMetadata{Repo: repo}
	m, err = auto.Rename(ctx, m.ID, user.ID, "來源標題")
	if err != nil || m.Title != "來源標題" || m.SuggestedTitle != "" {
		t.Fatalf("來源標題未套用：%v", err)
	}
	if _, err = repo.Rename(ctx, m.ID, user.ID, "手動名稱"); err != nil {
		t.Fatal(err)
	}
	m, err = auto.Rename(ctx, m.ID, user.ID, "來源標題")
	if err != nil || m.Title != "手動名稱" {
		t.Fatalf("手動名稱被覆蓋：%v", err)
	}
	projectID := uuid.NewString()
	if err := repo.Assign(ctx, m.ID, user.ID, projectID); !errors.Is(err, meeting.ErrNotFound) {
		t.Fatalf("指派了不存在的專案：%v", err)
	}
	if _, err := repo.CreateLive(ctx, meeting.Meeting{UserID: user.ID, Title: "即時", ProjectID: projectID}); !errors.Is(err, meeting.ErrStatusConflict) {
		t.Fatalf("即時會議帶入了不存在的專案：%v", err)
	}
}

func TestScheduledMeetingClaimRejectsStaleReminder(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	user := testUser(t, pool)
	repo := NewMeetingRepo(pool)
	at := time.Now().Add(5 * time.Minute)
	m, err := repo.Create(ctx, meeting.Meeting{UserID: user.ID, Title: "提醒", Status: meeting.StatusScheduled, ScheduledAt: &at})
	if err != nil {
		t.Fatal(err)
	}
	first, err := repo.ClaimReminder(ctx, m)
	if err != nil || first == nil {
		t.Fatal("未取得發送權", err)
	}
	if claim, err := repo.ClaimReminder(ctx, m); err != nil || claim != nil {
		t.Fatal("重複發送", err)
	}
	if _, err := pool.Exec(ctx, "UPDATE meetings SET scheduled_at=scheduled_at+interval '1 minute', reminded_at=NULL WHERE id=$1 AND user_id=$2", m.ID, user.ID); err != nil {
		t.Fatal(err)
	}
	if stale, err := repo.ClaimReminder(ctx, m); err != nil || stale != nil {
		t.Fatal("舊排程取得發送權", err)
	}
	m, err = repo.GetForUser(ctx, m.ID, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	next, err := repo.ClaimReminder(ctx, m)
	if err != nil || next == nil {
		t.Fatal("新排程未取得發送權", err)
	}
	if err := repo.ReleaseReminder(ctx, m, *first); err != nil {
		t.Fatal(err)
	}
	if duplicate, err := repo.ClaimReminder(ctx, m); err != nil || duplicate != nil {
		t.Fatal("舊請求意外釋放新排程", err)
	}
	if err := repo.ReleaseReminder(ctx, m, *next); err != nil {
		t.Fatal(err)
	}
	if retry, err := repo.ClaimReminder(ctx, m); err != nil || retry == nil {
		t.Fatal("發送失敗後無法重試", err)
	}
}
