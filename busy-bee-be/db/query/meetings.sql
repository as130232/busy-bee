-- name: CreateMeeting :one
INSERT INTO meetings (user_id, title, audio_gcs_path, status, scenario, language, scheduled_at, remind_before_min, source_url)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: GetMeetingForUser :one
SELECT * FROM meetings WHERE id = $1 AND user_id = $2;

-- name: UpdateMeetingStatus :one
UPDATE meetings
SET status = sqlc.arg(to_status), updated_at = now()
WHERE id = $1 AND status = sqlc.arg(from_status)
RETURNING *;

-- name: GetMeeting :one
-- 系統層 lookup（worker 處理管線 / 語意索引回填）：以可信 meetingID 取件，
-- 是 worker 得知 owner 的入口，故無 user_id 條件。所有面向使用者的查詢一律用 GetMeetingForUser。
SELECT * FROM meetings WHERE id = $1;

-- name: SaveMeetingTranscript :one
UPDATE meetings
SET transcript = $2, transcript_segments = $3, duration_seconds = $4, updated_at = now()
WHERE id = $1 AND user_id = $5
RETURNING *;

-- name: UpdateMeetingSpeakerNames :one
UPDATE meetings
SET speaker_names = sqlc.arg(speaker_names), updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: UpdateMeetingSummary :one
UPDATE meetings
SET summary = $2, updated_at = now()
WHERE id = $1 AND user_id = $3
RETURNING *;

-- name: UpdateMeetingSummarySections :one
UPDATE meetings
SET summary_sections = $2, updated_at = now()
WHERE id = $1 AND user_id = $3
RETURNING *;

-- name: UpdateMeetingTranscriptSegments :one
UPDATE meetings
SET transcript = $3, transcript_segments = $4, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: SetMeetingCompleted :one
UPDATE meetings
SET status = 'completed', processed_at = now(),
    audio_expires_at = CASE (SELECT content->>'retention' FROM user_libraries WHERE user_id = meetings.user_id)
        WHEN 'week' THEN now() + interval '7 days'
        WHEN 'month' THEN now() + interval '30 days'
        WHEN 'text' THEN now()
        ELSE NULL END, error_message = '', updated_at = now()
WHERE id = $1 AND status = 'analyzing'
RETURNING *;

-- name: ListMeetingsForUser :many
SELECT * FROM meetings
WHERE user_id = $1
  AND (sqlc.arg(search)::text = ''
       OR title ILIKE '%' || sqlc.arg(search) || '%'
       OR transcript ILIKE '%' || sqlc.arg(search) || '%'
       OR speaker_names::text ILIKE '%' || sqlc.arg(search) || '%')
ORDER BY created_at DESC
LIMIT 100;

-- name: CreateScheduledMeeting :one
INSERT INTO meetings (user_id, title, status, scenario, language, scheduled_at, remind_before_min)
VALUES ($1, $2, 'scheduled', $3, $4, $5, $6)
RETURNING *;

-- name: UpdateMeetingSchedule :one
UPDATE meetings
SET title = $3, scheduled_at = $4, remind_before_min = $5, reminded_at = NULL, updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'scheduled'
RETURNING *;

-- name: ListDueReminders :many
SELECT * FROM meetings
WHERE status = 'scheduled'
  AND reminded_at IS NULL
  AND scheduled_at IS NOT NULL
  AND scheduled_at - make_interval(mins => remind_before_min) <= now()
  AND scheduled_at > now() - interval '1 hour'
ORDER BY scheduled_at
LIMIT 50;

-- name: ClaimMeetingReminder :one
UPDATE meetings SET reminded_at = now(), updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'scheduled' AND reminded_at IS NULL
  AND scheduled_at = $3 AND remind_before_min = $4 AND title = $5
  AND scheduled_at - make_interval(mins => remind_before_min) <= now()
  AND scheduled_at > now() - interval '1 hour'
RETURNING reminded_at;

-- name: ReleaseMeetingReminder :exec
UPDATE meetings SET reminded_at = NULL, updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'scheduled' AND reminded_at = $3
  AND live_started_at IS NULL;

-- name: ListUnfinishedMeetingIDs :many
SELECT id FROM meetings
WHERE status IN ('pending', 'transcribing', 'analyzing')
ORDER BY created_at;

-- name: SetMeetingFailed :one
UPDATE meetings
SET status = 'failed', error_message = $2, updated_at = now()
WHERE id = $1 AND status IN ('pending', 'transcribing', 'analyzing')
RETURNING *;

-- name: RenameMeeting :one
UPDATE meetings
SET title = $3, title_edited = true, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: UpdateMeetingTags :one
UPDATE meetings
SET tags = $3, tags_edited = true, updated_at = now()
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: DeleteMeeting :one
WITH removed AS (
    DELETE FROM meetings WHERE meetings.id = $1 AND meetings.user_id = $2
    RETURNING audio_gcs_path, user_id, live_started_at, live_seconds
), usage_saved AS (
    INSERT INTO removed_live_usage (user_id, month_start, seconds)
    SELECT removed.user_id, date_trunc('month', live_started_at AT TIME ZONE 'Asia/Taipei') AT TIME ZONE 'Asia/Taipei', live_seconds
    FROM removed WHERE live_started_at IS NOT NULL AND live_seconds > 0
    ON CONFLICT ON CONSTRAINT removed_live_usage_pkey DO UPDATE SET seconds = removed_live_usage.seconds + EXCLUDED.seconds
)
SELECT audio_gcs_path FROM removed;

-- name: CreateLiveMeeting :one
-- 即時會議（F-LIVE）：建立即為 live，音檔路徑先決定（結束後直傳 GCS）。
INSERT INTO meetings (user_id, title, audio_gcs_path, status, scenario, language, live_started_at, project_id, temporary_live)
SELECT sqlc.arg(user_id)::uuid, sqlc.arg(title)::text, sqlc.arg(audio_gcs_path)::text, 'live',
       sqlc.arg(scenario)::text, sqlc.arg(language)::text, now(), sqlc.arg(project_id)::text, sqlc.arg(temporary_live)::boolean
WHERE sqlc.arg(project_id)::text = '' OR EXISTS (
    SELECT 1 FROM user_libraries l WHERE l.user_id = sqlc.arg(user_id)::uuid
    AND l.content->'projects' @> jsonb_build_array(jsonb_build_object('id', sqlc.arg(project_id)::text))
    FOR SHARE
)
RETURNING *;

-- name: StartLiveFromScheduled :one
-- 從排程開始即時會議：補音檔路徑、標記已提醒（避免結束回到 scheduled 後又被提醒）。
UPDATE meetings
SET status = 'live', audio_gcs_path = $3, project_id = COALESCE(NULLIF(sqlc.arg(project_id)::text, ''), project_id), live_started_at = now(), reminded_at = COALESCE(reminded_at, now()), updated_at = now()
WHERE meetings.id = $1 AND meetings.user_id = $2 AND status = 'scheduled'
AND audio_gcs_path = '' AND live_started_at IS NULL AND scheduled_at IS NOT NULL
AND (sqlc.arg(project_id)::text = '' OR EXISTS (
    SELECT 1 FROM user_libraries l WHERE l.user_id = $2
    AND l.content->'projects' @> jsonb_build_array(jsonb_build_object('id', sqlc.arg(project_id)::text))
    FOR SHARE
))
RETURNING *;

-- name: AddMeetingLiveSeconds :one
UPDATE meetings
SET live_seconds = live_seconds + sqlc.arg(seconds)::int, updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'live'
RETURNING *;

-- name: SumLiveSecondsSince :one
SELECT (COALESCE(SUM(live_seconds), 0) + COALESCE(
    (SELECT SUM(seconds) FROM removed_live_usage WHERE removed_live_usage.user_id=$1 AND month_start >= sqlc.arg(since)), 0))::bigint AS total
FROM meetings
WHERE meetings.user_id = $1 AND live_started_at >= sqlc.arg(since);

-- name: FinishLiveMeeting :one
-- 結束即時會議：存會議中筆記，回到 scheduled（待上傳音訊），之後走既有 complete-upload。
UPDATE meetings
SET live_notes = $3, status = 'scheduled', updated_at = now()
WHERE id = $1 AND user_id = $2 AND status = 'live' AND NOT temporary_live
RETURNING *;
