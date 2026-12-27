package actionitem

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/google/uuid"
)

type fakeReminderEditor struct {
	calls int
	err   error
}

func (f *fakeReminderEditor) UpdateReminder(_ context.Context, id, userID uuid.UUID, settings actionitem.ReminderSettings) (actionitem.ActionItem, error) {
	f.calls++
	return actionitem.ActionItem{ID: id, UserID: userID, DueAt: &settings.DueAt, RemindBeforeMin: settings.BeforeMin}, f.err
}

func TestReminderSettings(t *testing.T) {
	user, id := uuid.New(), uuid.New()
	repo := &fakeReminderEditor{}
	uc := NewReminderUC(repo)
	deadline := time.Now().Add(4 * 24 * time.Hour)
	for _, minutes := range []int{0, 60, 1440, 4320} {
		item, err := uc.Execute(context.Background(), user, id, actionitem.ReminderSettings{DueAt: deadline, BeforeMin: minutes})
		if err != nil || item.UserID != user || item.ID != id || item.RemindBeforeMin != minutes || !item.DueAt.Equal(deadline) {
			t.Fatalf("設定錯誤 %+v %v", item, err)
		}
	}
	for _, settings := range []actionitem.ReminderSettings{
		{DueAt: deadline, BeforeMin: -1}, {DueAt: deadline, BeforeMin: 30}, {DueAt: time.Now().Add(-time.Minute)}, {},
	} {
		_, err := uc.Execute(context.Background(), user, id, settings)
		var appErr *apperr.Error
		if !errors.As(err, &appErr) || appErr.Code != errcode.Param {
			t.Fatalf("不合法的提醒設定應拒絕：%+v %v", settings, err)
		}
	}
	if repo.calls != 4 {
		t.Fatalf("不合法的設定不應寫入，收到 %d 次呼叫", repo.calls)
	}
	repo.err = actionitem.ErrNotFound
	_, err := uc.Execute(context.Background(), user, id, actionitem.ReminderSettings{DueAt: deadline})
	var appErr *apperr.Error
	if !errors.As(err, &appErr) || appErr.Code != errcode.NotFound {
		t.Fatalf("非本人待辦須回 404，收到 %v", err)
	}
}
