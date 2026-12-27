//go:build integration

package db

import (
	"context"
	"fmt"
	"io/fs"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/as130232/busy-bee/busy-bee-be/db/migrations"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
)

// 每次都在新 schema 內從空資料庫建立 19 版，整個測試交易最後回滾。
// public 僅供已安裝的 vector 型別和索引使用。
func TestLibraryMigrationRoundTrip(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	schema := pgx.Identifier{"migration_" + uuid.NewString()}.Sanitize()
	exec("CREATE SCHEMA " + schema)
	exec("SET LOCAL search_path = " + schema + ", public")
	apply := func(n int, direction string) {
		t.Helper()
		files, err := fs.Glob(migrations.FS, fmt.Sprintf("%06d_*.%s.sql", n, direction))
		if err != nil || len(files) != 1 {
			t.Fatalf("migration %d %s: %v %v", n, direction, files, err)
		}
		data, err := migrations.FS.ReadFile(files[0])
		if err != nil {
			t.Fatal(err)
		}
		exec(string(data))
	}
	for i := 1; i <= 19; i++ {
		apply(i, "up")
	}
	uid, mid := uuid.New(), uuid.New()
	exec("INSERT INTO users(id, firebase_uid, email) VALUES ($1, 'legacy', 'legacy@example.invalid')", uid)
	exec("INSERT INTO meetings(id, user_id, title, status, audio_gcs_path) VALUES ($1, $2, '舊標題', 'failed', 'old.webm')", mid, uid)
	exec("INSERT INTO action_items(meeting_id, user_id, description, due_at, reminded_at) VALUES ($1, $2, '舊待辦', now(), now())", mid, uid)
	q := sqlcgen.New(tx)
	for pass := 0; pass < 2; pass++ {
		apply(20, "up")
		apply(21, "up")
		apply(22, "up")
		apply(23, "up")
		if _, err := q.ApplyAutoTitle(ctx, sqlcgen.ApplyAutoTitleParams{ID: mid, UserID: uid, Title: "新建議"}); err != nil {
			t.Fatal(err)
		}
		if _, err := q.ApplyAutoTags(ctx, sqlcgen.ApplyAutoTagsParams{ID: mid, UserID: uid, Tags: []string{"新標籤"}}); err != nil {
			t.Fatal(err)
		}
		m, err := q.GetMeetingForUser(ctx, sqlcgen.GetMeetingForUserParams{ID: mid, UserID: uid})
		if err != nil || m.Title != "舊標題" || len(m.Tags) != 0 || m.SuggestedTitle != "新建議" || m.AudioGcsPath != "old.webm" || m.AudioExpiresAt != nil || m.AudioDeleting || m.TemporaryLive || m.ProjectID != "" {
			t.Fatalf("升級第 %d 次後舊會議不相容：%v", pass+1, err)
		}
		var valid bool
		if err := tx.QueryRow(ctx, "SELECT remind_before_min=0 AND due_at IS NOT NULL AND reminded_at IS NOT NULL FROM action_items WHERE meeting_id=$1 AND user_id=$2", mid, uid).Scan(&valid); err != nil || !valid {
			t.Fatalf("舊待辦提醒異常：%v", err)
		}
		if pass == 0 {
			apply(23, "down")
			apply(22, "down")
			apply(21, "down")
			apply(20, "down")
			if err := tx.QueryRow(ctx, "SELECT title='舊標題' AND audio_gcs_path='old.webm' FROM meetings WHERE id=$1 AND user_id=$2", mid, uid).Scan(&valid); err != nil || !valid {
				t.Fatalf("降版後舊資料異常：%v", err)
			}
		}
	}
}
