-- name: ListQACatalog :many
SELECT id, title, created_at, summary
FROM meetings
WHERE user_id = sqlc.arg(user_id)
  AND (sqlc.narg(scope)::uuid[] IS NULL OR id = ANY(sqlc.narg(scope)::uuid[]))
ORDER BY created_at DESC
LIMIT sqlc.arg(max_rows);

-- name: ListQASegments :many
SELECT id, transcript_segments
FROM meetings
WHERE user_id = sqlc.arg(user_id) AND id = ANY(sqlc.arg(scope)::uuid[]);
