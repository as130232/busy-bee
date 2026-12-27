-- name: ReadLibrary :one
SELECT version, content FROM user_libraries WHERE user_id = $1;

-- name: LockLibrary :exec
-- 等待並行的 FOR SHARE 指派完成，下一個 statement 才能看見剛提交的會議關聯。
SELECT user_id FROM user_libraries WHERE user_id = $1 FOR UPDATE;

-- name: SaveLibrary :one
WITH saved AS (
INSERT INTO user_libraries (user_id, version, content)
SELECT sqlc.arg(user_id)::uuid, 1, sqlc.arg(content)::jsonb
WHERE sqlc.arg(expected)::int = 0 OR EXISTS (
    SELECT 1 FROM user_libraries WHERE user_id = sqlc.arg(user_id)
)
ON CONFLICT (user_id) DO UPDATE SET version = user_libraries.version + 1, content = EXCLUDED.content
WHERE user_libraries.version = sqlc.arg(expected)
RETURNING user_id, content, version
), detached AS (
    UPDATE meetings m SET project_id = ''
    FROM saved s WHERE m.user_id = s.user_id AND m.project_id <> ''
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(s.content->'projects') AS p WHERE p->>'id' = m.project_id
    )
)
SELECT version FROM saved;

-- name: SetMeetingProject :execrows
UPDATE meetings SET project_id = $3, updated_at = now() WHERE meetings.id = $1 AND meetings.user_id = $2
AND ($3::text = '' OR EXISTS (
    SELECT 1 FROM user_libraries l WHERE l.user_id = $2
    AND l.content->'projects' @> jsonb_build_array(jsonb_build_object('id', $3::text))
    FOR SHARE
));

-- name: GetMeetingProject :one
SELECT project_id FROM meetings WHERE id = $1 AND user_id = $2;

-- name: ApplyAutoTitle :execrows
UPDATE meetings SET title = CASE
    WHEN title_edited OR scheduled_at IS NOT NULL OR live_started_at IS NOT NULL THEN title
    ELSE sqlc.arg(title)::text END,
    suggested_title = CASE WHEN source_url = '' THEN sqlc.arg(title)::text ELSE '' END,
    updated_at = now()
WHERE id = $1 AND user_id = $2;

-- name: ApplyAutoTags :execrows
UPDATE meetings SET tags = $3, updated_at = now()
WHERE id = $1 AND user_id = $2 AND NOT tags_edited AND cardinality(tags) = 0;

-- name: ListExpiredAudio :many
-- 排程掃描只讀識別欄位，執行刪除前再次驗證 owner 與狀態。
SELECT m.id, m.user_id FROM meetings m JOIN users u ON u.id = m.user_id
WHERE m.status = 'completed' AND m.audio_expires_at <= now() AND m.audio_gcs_path <> ''
AND (NOT m.audio_deleting OR m.audio_expires_at <= now() - interval '1 minute')
AND NOT EXISTS (SELECT 1 FROM transcript_corrections c WHERE c.meeting_id=m.id AND c.user_id=m.user_id AND c.status IN ('queued', 'running'))
ORDER BY m.audio_expires_at LIMIT 50;

-- name: ClaimAudioRemoval :one
UPDATE meetings m SET audio_deleting = true, audio_expires_at = now()
WHERE m.id = $1 AND m.user_id = $2 AND m.status = 'completed' AND m.audio_gcs_path <> ''
AND (NOT m.audio_deleting OR m.audio_expires_at <= now() - interval '1 minute')
AND NOT EXISTS (SELECT 1 FROM transcript_corrections c WHERE c.meeting_id=m.id AND c.user_id=m.user_id AND c.status IN ('queued', 'running'))
RETURNING audio_gcs_path;

-- name: FinishAudioRemoval :execrows
UPDATE meetings SET audio_gcs_path = '', audio_expires_at = NULL, audio_deleting = false, updated_at = now()
WHERE id = $1 AND user_id = $2 AND audio_gcs_path = $3 AND audio_deleting;

-- name: ProjectHistory :many
SELECT m.id, m.title, m.created_at, m.summary, m.summary_sections,
    ARRAY(SELECT concat_ws(' · ', a.description, nullif(a.assignee, ''), nullif(a.due_text,''))
    FROM action_items a WHERE a.user_id=m.user_id AND a.meeting_id=m.id AND NOT a.done ORDER BY a.sort_order)::text[] AS pending
FROM meetings m WHERE m.user_id=$1 AND m.project_id=$2 AND m.status='completed'
ORDER BY m.created_at DESC, m.id DESC LIMIT 30;

-- name: LockAudio :one
SELECT audio_gcs_path FROM meetings
WHERE id = $1 AND user_id = $2 AND status = 'completed'
FOR UPDATE;

-- name: CleanStaleTemporary :exec
-- 僅清除明確指定為暫存且逾期的紀錄，保留每月總用量。
WITH removed AS (
    DELETE FROM meetings m USING users u
    WHERE m.user_id = u.id AND m.temporary_live AND m.status = 'live'
        AND m.updated_at < now() - interval '24 hours'
    RETURNING m.user_id, m.live_started_at, m.live_seconds
)
INSERT INTO removed_live_usage (user_id, month_start, seconds)
SELECT removed.user_id, date_trunc('month', live_started_at AT TIME ZONE 'Asia/Taipei') AT TIME ZONE 'Asia/Taipei',
       SUM(live_seconds)
FROM removed WHERE live_started_at IS NOT NULL AND live_seconds > 0
GROUP BY 1, 2
ON CONFLICT ON CONSTRAINT removed_live_usage_pkey DO UPDATE SET seconds = removed_live_usage.seconds + EXCLUDED.seconds;
