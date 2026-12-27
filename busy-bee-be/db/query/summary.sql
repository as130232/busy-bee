-- name: ListSummaryVersions :many
SELECT archived_at, summary, sections, pins FROM summary_versions
WHERE meeting_id=$1 AND user_id=$2 ORDER BY archived_at DESC LIMIT 20;

-- name: LockSummary :one
SELECT updated_at FROM meetings WHERE id=$1 AND user_id=$2 AND status='completed' FOR UPDATE;

-- name: ReplaceSummary :one
-- 先在同一交易鎖住主列，等並行的校正開始交易提交後，這個 statement 才能看見它。
UPDATE meetings m
SET summary=sqlc.arg(summary), summary_sections=sqlc.arg(sections), summary_pins=sqlc.arg(pins),
    updated_at=GREATEST(clock_timestamp(),m.updated_at+interval '1 microsecond')
WHERE m.id=sqlc.arg(id) AND m.user_id=sqlc.arg(user_id) AND m.status='completed'
  AND m.updated_at=sqlc.arg(revision)
  AND NOT EXISTS (SELECT 1 FROM transcript_corrections c
    WHERE c.meeting_id=m.id AND c.user_id=m.user_id AND c.status IN ('queued','running'))
RETURNING m.*;
