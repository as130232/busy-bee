-- name: InsertActionItem :one
INSERT INTO action_items (meeting_id, user_id, description, assignee, due_text, due_at, source, sort_order)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING *;

-- name: DeleteActionItemsForMeeting :exec
-- 只刪 LLM 抽取的行動項；手動新增（source='manual'）保留，重跑分析不受影響。
DELETE FROM action_items WHERE meeting_id = $1 AND source = 'llm';

-- name: ListActionItemsByMeeting :many
SELECT * FROM action_items WHERE meeting_id = $1 ORDER BY sort_order, created_at;

-- name: ListPendingActionItemsForUser :many
SELECT ai.*, m.title AS meeting_title
FROM action_items ai
JOIN meetings m ON m.id = ai.meeting_id AND m.user_id = ai.user_id
WHERE ai.user_id = $1 AND ai.done = false
ORDER BY ai.created_at DESC
LIMIT 100;

-- name: SetActionItemDone :one
UPDATE action_items
SET done = $3, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: UpdateActionItemDescription :one
UPDATE action_items
SET description = $3, edited = true, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: UpdateActionItemReminder :one
-- 變更提前量不重發；只有更改到期時間才建立新提醒。手動設定過的待辦在 AI 校正時保留。
UPDATE action_items
SET due_at = sqlc.arg(deadline)::timestamptz,
    remind_before_min = sqlc.arg(lead_minutes),
    reminded_at = CASE WHEN due_at IS DISTINCT FROM sqlc.arg(deadline)::timestamptz THEN NULL ELSE reminded_at END,
    edited = true, updated_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND NOT done
RETURNING *;

-- name: ListDueActionItemReminders :many
SELECT ai.*, m.title AS meeting_title
FROM action_items ai
JOIN meetings m ON m.id = ai.meeting_id AND m.user_id = ai.user_id
WHERE ai.done = false
  AND ai.reminded_at IS NULL
  AND ai.due_at IS NOT NULL
  AND ai.due_at <= now() + ai.remind_before_min * interval '1 minute'
  AND ai.due_at > now() - interval '2 days'
ORDER BY ai.due_at - ai.remind_before_min * interval '1 minute'
LIMIT 50;

-- name: ClaimActionItemReminder :one
UPDATE action_items
SET reminded_at = now(), updated_at = now()
WHERE id = $1 AND user_id = $2 AND NOT done AND reminded_at IS NULL
  AND due_at = $3 AND remind_before_min = $4 AND description = $5
  AND due_at <= now() + remind_before_min * interval '1 minute'
RETURNING reminded_at;

-- name: ReleaseActionItemReminder :exec
UPDATE action_items SET reminded_at = NULL, updated_at = now()
WHERE id = $1 AND user_id = $2 AND reminded_at = $3;

-- name: DeleteActionItem :execrows
DELETE FROM action_items WHERE id = $1 AND user_id = $2;

-- name: DeleteReplaceableActionItem :execrows
-- AI 校正覆蓋用：只刪「仍是」未勾選、未改內容的 AI 抽取項；期間被使用者動過的不刪（0 列不視為錯誤）。
DELETE FROM action_items
WHERE id = $1 AND user_id = $2 AND source = 'llm' AND NOT done AND NOT edited;
