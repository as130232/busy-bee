package actionitem

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

type ReminderUC struct {
	items actionitem.ReminderEditor
}

func NewReminderUC(items actionitem.ReminderEditor) *ReminderUC {
	return &ReminderUC{items: items}
}

func (uc *ReminderUC) Execute(ctx context.Context, userID, itemID uuid.UUID, settings actionitem.ReminderSettings) (actionitem.ActionItem, error) {
	if !settings.Valid(time.Now()) {
		return actionitem.ActionItem{}, apperr.New(errcode.Param, "dueAt/remindBeforeMin")
	}
	item, err := uc.items.UpdateReminder(ctx, itemID, userID, settings)
	if errors.Is(err, actionitem.ErrNotFound) {
		return actionitem.ActionItem{}, apperr.New(errcode.NotFound)
	}
	if err != nil {
		return actionitem.ActionItem{}, apperr.Wrap(err, errcode.Internal)
	}
	return item, nil
}
