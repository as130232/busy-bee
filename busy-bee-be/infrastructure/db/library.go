package db

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func (r *MeetingRepo) ReadLibrary(ctx context.Context, owner string) (mc.Library, error) {
	uid, err := uuid.Parse(owner)
	if err != nil {
		return mc.Library{}, err
	}
	row, err := r.q.ReadLibrary(ctx, uid)
	if errors.Is(err, pgx.ErrNoRows) {
		return mc.Library{Terms: []mc.Term{}, Projects: []mc.Project{}, Retention: "keep"}, nil
	}
	if err != nil {
		return mc.Library{}, err
	}
	var l mc.Library
	if err = json.Unmarshal(row.Content, &l); err != nil {
		return l, err
	}
	l.Version = int(row.Version)
	return l, nil
}

func (r *MeetingRepo) LockLibrary(ctx context.Context, uid uuid.UUID) error {
	return r.q.LockLibrary(ctx, uid)
}

func (r *MeetingRepo) SaveLibrary(ctx context.Context, owner string, l mc.Library) (mc.Library, error) {
	uid, err := uuid.Parse(owner)
	if err != nil {
		return mc.Library{}, err
	}
	// 舊版客戶端省略欄位時保留模板。清空模板須傳 []，版本衝突仍由 SaveLibrary 拒絕。
	if l.Templates == nil && l.Version > 0 {
		old, e := r.ReadLibrary(ctx, owner)
		if e != nil {
			return mc.Library{}, e
		}
		l.Templates = old.Templates
	}
	b, err := json.Marshal(l)
	if err != nil {
		return mc.Library{}, err
	}
	v, err := r.q.SaveLibrary(ctx, sqlcgen.SaveLibraryParams{UserID: uid, Content: b, Expected: int32(l.Version)})
	if errors.Is(err, pgx.ErrNoRows) {
		return mc.Library{}, mc.ErrLibraryChanged
	}
	l.Version = int(v)
	return l, err
}

func (r *MeetingRepo) Project(ctx context.Context, id, uid uuid.UUID) (string, error) {
	return r.q.GetMeetingProject(ctx, sqlcgen.GetMeetingProjectParams{ID: id, UserID: uid})
}

func (r *MeetingRepo) Assign(ctx context.Context, id, uid uuid.UUID, project string) error {
	n, err := r.q.SetMeetingProject(ctx, sqlcgen.SetMeetingProjectParams{ID: id, UserID: uid, ProjectID: project})
	if err == nil && n == 0 {
		return meeting.ErrNotFound
	}
	return err
}

func (r *MeetingRepo) ClaimAudio(ctx context.Context, id, uid uuid.UUID) (string, error) {
	path, err := r.q.ClaimAudioRemoval(ctx, sqlcgen.ClaimAudioRemovalParams{ID: id, UserID: uid})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", meeting.ErrStatusConflict
	}
	return path, err
}

func (r *MeetingRepo) FinishAudio(ctx context.Context, id, uid uuid.UUID, path string) error {
	_, err := r.q.FinishAudioRemoval(ctx, sqlcgen.FinishAudioRemovalParams{ID: id, UserID: uid, AudioGcsPath: path})
	return err
}

func (r *MeetingRepo) Expired(ctx context.Context) ([]meeting.Meeting, error) {
	rows, err := r.q.ListExpiredAudio(ctx)
	out := make([]meeting.Meeting, 0, len(rows))
	for _, m := range rows {
		out = append(out, meeting.Meeting{ID: m.ID, UserID: m.UserID})
	}
	return out, err
}

// AutoMetadata 僅供 worker 寫入，條件在 UPDATE 當下判斷，避免覆蓋同時發生的手動修改。
type AutoMetadata struct{ Repo *MeetingRepo }

func (a AutoMetadata) Rename(ctx context.Context, id, uid uuid.UUID, title string) (meeting.Meeting, error) {
	_, err := a.Repo.q.ApplyAutoTitle(ctx, sqlcgen.ApplyAutoTitleParams{ID: id, UserID: uid, Title: title})
	if err != nil {
		return meeting.Meeting{}, err
	}
	return a.Repo.GetForUser(ctx, id, uid)
}

func (a AutoMetadata) UpdateTags(ctx context.Context, id, uid uuid.UUID, tags []string) (meeting.Meeting, error) {
	_, err := a.Repo.q.ApplyAutoTags(ctx, sqlcgen.ApplyAutoTagsParams{ID: id, UserID: uid, Tags: tags})
	if err != nil {
		return meeting.Meeting{}, err
	}
	return a.Repo.GetForUser(ctx, id, uid)
}

func (r *MeetingRepo) History(ctx context.Context, uid uuid.UUID, project string) ([]meeting.HistoryEntry, error) {
	rows, err := r.q.ProjectHistory(ctx, sqlcgen.ProjectHistoryParams{UserID: uid, ProjectID: project})
	if err != nil {
		return nil, err
	}
	entries := make([]meeting.HistoryEntry, 0, len(rows))
	for _, m := range rows {
		e := meeting.HistoryEntry{MeetingID: m.ID.String(), Date: m.CreatedAt, Title: m.Title, Summary: m.Summary, Sections: []meeting.SummarySection{}, Pending: m.Pending}
		var sections []meeting.SummarySection
		unmarshalJSONB(ctx, m.ID, "summarySections", m.SummarySections, &sections)
		for _, s := range sections {
			if (s.Type == "decisions" || s.Type == "open_questions") && len(s.Items) > 0 {
				e.Sections = append(e.Sections, s)
			}
		}
		entries = append(entries, e)
	}
	return entries, nil
}

func WithMeetingTx(ctx context.Context, pool *pgxpool.Pool, fn func(*MeetingRepo) error) error {
	return WithTx(ctx, pool, func(tx pgx.Tx) error {
		return fn(&MeetingRepo{q: sqlcgen.New(tx)})
	})
}
func (r *MeetingRepo) LockAudio(ctx context.Context, id, uid uuid.UUID) error {
	_, err := r.q.LockAudio(ctx, sqlcgen.LockAudioParams{ID: id, UserID: uid})
	if errors.Is(err, pgx.ErrNoRows) {
		return meeting.ErrNotFound
	}
	return err
}

func (r *MeetingRepo) CleanStaleTemporary(ctx context.Context) error {
	return r.q.CleanStaleTemporary(ctx)
}
