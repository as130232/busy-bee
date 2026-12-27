//go:build integration

package db

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
)

func TestActionItemReminder_ClaimAndReschedule(t *testing.T) {
	ctx := context.Background()
	pool := testPool(t)
	user := testUser(t, pool)
	meeting := completedMeeting(t, pool, user.ID, "會議", "紀錄")
	repo := NewActionItemRepo(pool)
	item, err := repo.InsertManual(ctx, meeting.ID, user.ID, "待辦", "")
	if err != nil {
		t.Fatal(err)
	}
	settings := actionitem.ReminderSettings{DueAt: time.Now().Add(30 * time.Minute), BeforeMin: 60}
	if _, err := repo.UpdateReminder(ctx, item.ID, uuid.New(), settings); !errors.Is(err, actionitem.ErrNotFound) {
		t.Fatal("應拒絕其他帳號", err)
	}
	item, err = repo.UpdateReminder(ctx, item.ID, user.ID, settings)
	if err != nil || !item.Edited {
		t.Fatal("設定失敗", err)
	}
	beforeEdit := item
	item, err = repo.UpdateDescription(ctx, item.ID, user.ID, "更新後的待辦")
	if err != nil {
		t.Fatal(err)
	}
	if stale, err := repo.ClaimReminder(ctx, beforeEdit); err != nil || stale != nil {
		t.Fatal("不應使用過時的待辦內容推播", err)
	}
	at, err := repo.ClaimReminder(ctx, item)
	if err != nil || at == nil {
		t.Fatal("應取得發送權", err)
	}
	if second, err := repo.ClaimReminder(ctx, item); err != nil || second != nil {
		t.Fatal("不應重複取得發送權", err)
	}
	settings.BeforeMin = 1440
	updated, err := repo.UpdateReminder(ctx, item.ID, user.ID, settings)
	if err != nil || updated.RemindedAt == nil {
		t.Fatal("只更改提前量不應重排", err)
	}
	settings.DueAt = settings.DueAt.Add(time.Hour)
	updated, err = repo.UpdateReminder(ctx, item.ID, user.ID, settings)
	if err != nil || updated.RemindedAt != nil {
		t.Fatal("變更到期時間應重排", err)
	}
	if stale, err := repo.ClaimReminder(ctx, item); err != nil || stale != nil {
		t.Fatal("不應發送過時的提醒", err)
	}
	claimed, err := repo.ClaimReminder(ctx, updated)
	if err != nil || claimed == nil {
		t.Fatal("新提醒應取得發送權", err)
	}
	if err := repo.ReleaseReminder(ctx, updated, *claimed); err != nil {
		t.Fatal(err)
	}
	if retry, err := repo.ClaimReminder(ctx, updated); err != nil || retry == nil {
		t.Fatal("全部發送失敗應釋放供重試", err)
	}
}
