package db

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	domainactionitem "github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

// ActionItemRepo 以 sqlc 實作 domain/actionitem.Repository。
type ActionItemRepo struct {
	q *sqlcgen.Queries
}

var (
	_ domainactionitem.Repository         = (*ActionItemRepo)(nil)
	_ domainactionitem.ReminderRepository = (*ActionItemRepo)(nil)
)

func NewActionItemRepo(pool *pgxpool.Pool) *ActionItemRepo {
	return &ActionItemRepo{q: sqlcgen.New(pool)}
}

func (r *ActionItemRepo) Insert(ctx context.Context, meetingID, userID uuid.UUID, item domainactionitem.Extracted, sortOrder int) (domainactionitem.ActionItem, error) {
	row, err := r.q.InsertActionItem(ctx, sqlcgen.InsertActionItemParams{
		MeetingID:   meetingID,
		UserID:      userID,
		Description: item.Description,
		Assignee:    item.Assignee,
		DueText:     item.DueText,
		DueAt:       item.DueDate(), // 由 dueISO 解析；無則 nil
		Source:      "llm",
		SortOrder:   int32(sortOrder),
	})
	if err != nil {
		return domainactionitem.ActionItem{}, fmt.Errorf("db.InsertActionItem: %w", err)
	}
	return toDomainActionItem(row), nil
}

// InsertManual 使用者手動新增一筆待辦（source='manual'）。
func (r *ActionItemRepo) InsertManual(ctx context.Context, meetingID, userID uuid.UUID, description, assignee string) (domainactionitem.ActionItem, error) {
	row, err := r.q.InsertActionItem(ctx, sqlcgen.InsertActionItemParams{
		MeetingID:   meetingID,
		UserID:      userID,
		Description: description,
		Assignee:    assignee,
		Source:      "manual",
	})
	if err != nil {
		return domainactionitem.ActionItem{}, fmt.Errorf("db.InsertActionItem manual: %w", err)
	}
	return toDomainActionItem(row), nil
}

func (r *ActionItemRepo) DeleteForMeeting(ctx context.Context, meetingID uuid.UUID) error {
	if err := r.q.DeleteActionItemsForMeeting(ctx, meetingID); err != nil {
		return fmt.Errorf("db.DeleteActionItemsForMeeting: %w", err)
	}
	return nil
}

func (r *ActionItemRepo) ListByMeeting(ctx context.Context, meetingID uuid.UUID) ([]domainactionitem.ActionItem, error) {
	rows, err := r.q.ListActionItemsByMeeting(ctx, meetingID)
	if err != nil {
		return nil, fmt.Errorf("db.ListActionItemsByMeeting: %w", err)
	}
	out := make([]domainactionitem.ActionItem, len(rows))
	for i, row := range rows {
		out[i] = toDomainActionItem(row)
	}
	return out, nil
}

func (r *ActionItemRepo) ListPendingForUser(ctx context.Context, userID uuid.UUID) ([]domainactionitem.PendingItem, error) {
	rows, err := r.q.ListPendingActionItemsForUser(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("db.ListPendingActionItemsForUser: %w", err)
	}
	out := make([]domainactionitem.PendingItem, len(rows))
	for i, row := range rows {
		out[i] = domainactionitem.PendingItem{
			ActionItem: domainactionitem.ActionItem{
				ID:              row.ID,
				MeetingID:       row.MeetingID,
				UserID:          row.UserID,
				Description:     row.Description,
				Assignee:        row.Assignee,
				DueText:         row.DueText,
				DueAt:           row.DueAt,
				RemindedAt:      row.RemindedAt,
				RemindBeforeMin: int(row.RemindBeforeMin),
				Done:            row.Done,
				CreatedAt:       row.CreatedAt,
			},
			MeetingTitle: row.MeetingTitle,
		}
	}
	return out, nil
}

// ListDueReminders 到期未提醒的行動項（實作 domainactionitem.ReminderRepository）。
func (r *ActionItemRepo) ListDueReminders(ctx context.Context) ([]domainactionitem.PendingItem, error) {
	rows, err := r.q.ListDueActionItemReminders(ctx)
	if err != nil {
		return nil, fmt.Errorf("db.ListDueActionItemReminders: %w", err)
	}
	out := make([]domainactionitem.PendingItem, len(rows))
	for i, row := range rows {
		out[i] = domainactionitem.PendingItem{
			ActionItem: domainactionitem.ActionItem{
				ID:              row.ID,
				MeetingID:       row.MeetingID,
				UserID:          row.UserID,
				Description:     row.Description,
				Assignee:        row.Assignee,
				DueText:         row.DueText,
				DueAt:           row.DueAt,
				RemindedAt:      row.RemindedAt,
				RemindBeforeMin: int(row.RemindBeforeMin),
				Done:            row.Done,
				CreatedAt:       row.CreatedAt,
			},
			MeetingTitle: row.MeetingTitle,
		}
	}
	return out, nil
}

func (r *ActionItemRepo) UpdateReminder(ctx context.Context, id, userID uuid.UUID, settings domainactionitem.ReminderSettings) (domainactionitem.ActionItem, error) {
	row, err := r.q.UpdateActionItemReminder(ctx, sqlcgen.UpdateActionItemReminderParams{
		ID: id, UserID: userID, Deadline: settings.DueAt, LeadMinutes: int32(settings.BeforeMin),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return domainactionitem.ActionItem{}, domainactionitem.ErrNotFound
	}
	if err != nil {
		return domainactionitem.ActionItem{}, apperr.Wrap(err, errcode.Internal)
	}
	return toDomainActionItem(row), nil
}

func (r *ActionItemRepo) ClaimReminder(ctx context.Context, item domainactionitem.ActionItem) (*time.Time, error) {
	claimed, err := r.q.ClaimActionItemReminder(ctx, sqlcgen.ClaimActionItemReminderParams{
		ID: item.ID, UserID: item.UserID, DueAt: item.DueAt, RemindBeforeMin: int32(item.RemindBeforeMin), Description: item.Description,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, apperr.Wrap(err, errcode.Internal)
	}
	return claimed, nil
}

func (r *ActionItemRepo) ReleaseReminder(ctx context.Context, item domainactionitem.ActionItem, claimedAt time.Time) error {
	if err := r.q.ReleaseActionItemReminder(ctx, sqlcgen.ReleaseActionItemReminderParams{
		ID: item.ID, UserID: item.UserID, RemindedAt: &claimedAt,
	}); err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	return nil
}

func (r *ActionItemRepo) SetDone(ctx context.Context, id, userID uuid.UUID, done bool) (domainactionitem.ActionItem, error) {
	row, err := r.q.SetActionItemDone(ctx, sqlcgen.SetActionItemDoneParams{
		ID:     id,
		UserID: userID,
		Done:   done,
	})
	if err != nil {
		return domainactionitem.ActionItem{}, mapNoRows(err, domainactionitem.ErrNotFound, "db.SetActionItemDone")
	}
	return toDomainActionItem(row), nil
}

// Delete 刪除單筆待辦（owner-only）；影響 0 列（非本人或不存在）回傳 ErrNotFound。
func (r *ActionItemRepo) Delete(ctx context.Context, id, userID uuid.UUID) error {
	rows, err := r.q.DeleteActionItem(ctx, sqlcgen.DeleteActionItemParams{ID: id, UserID: userID})
	if err != nil {
		return fmt.Errorf("db.DeleteActionItem: %w", err)
	}
	if rows == 0 {
		return domainactionitem.ErrNotFound
	}
	return nil
}

// UpdateDescription 修改待辦內容（owner-only：以 user_id 過濾）。
func (r *ActionItemRepo) UpdateDescription(ctx context.Context, id, userID uuid.UUID, description string) (domainactionitem.ActionItem, error) {
	row, err := r.q.UpdateActionItemDescription(ctx, sqlcgen.UpdateActionItemDescriptionParams{
		ID:          id,
		UserID:      userID,
		Description: description,
	})
	if err != nil {
		return domainactionitem.ActionItem{}, mapNoRows(err, domainactionitem.ErrNotFound, "db.UpdateActionItemDescription")
	}
	return toDomainActionItem(row), nil
}

func toDomainActionItem(row sqlcgen.ActionItem) domainactionitem.ActionItem {
	return domainactionitem.ActionItem{
		ID:              row.ID,
		MeetingID:       row.MeetingID,
		UserID:          row.UserID,
		Description:     row.Description,
		Assignee:        row.Assignee,
		DueText:         row.DueText,
		DueAt:           row.DueAt,
		RemindedAt:      row.RemindedAt,
		RemindBeforeMin: int(row.RemindBeforeMin),
		Done:            row.Done,
		Source:          row.Source,
		Edited:          row.Edited,
		CreatedAt:       row.CreatedAt,
	}
}
