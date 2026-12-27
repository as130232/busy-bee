package meetingcontext

import (
	"context"
	"errors"
	"log/slog"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/google/uuid"
)

type LibraryRepository interface {
	mc.LibraryStore
	CleanStaleTemporary(context.Context) error
	History(context.Context, uuid.UUID, string) ([]meeting.HistoryEntry, error)
	Assign(context.Context, uuid.UUID, uuid.UUID, string) error
	Project(context.Context, uuid.UUID, uuid.UUID) (string, error)
	GetForUser(context.Context, uuid.UUID, uuid.UUID) (meeting.Meeting, error)
	FinishAudio(context.Context, uuid.UUID, uuid.UUID, string) error
	Expired(context.Context) ([]meeting.Meeting, error)
}

type LibraryTx interface {
	LockLibrary(context.Context, uuid.UUID) error
	SaveLibrary(context.Context, string, mc.Library) (mc.Library, error)
	LockAudio(context.Context, uuid.UUID, uuid.UUID) error
	ClaimAudio(context.Context, uuid.UUID, uuid.UUID) (string, error)
}

type LibraryUC struct {
	WithTx   func(context.Context, func(LibraryTx) error) error
	Repo     LibraryRepository
	Contexts interface {
		List(context.Context, uuid.UUID, uuid.UUID) ([]mc.Context, error)
	}
	Storage interface {
		Delete(context.Context, string) error
	}
}

func (u LibraryUC) Read(ctx context.Context, uid uuid.UUID) (mc.Library, error) {
	l, err := u.Repo.ReadLibrary(ctx, uid.String())
	if err != nil {
		return l, apperr.Wrap(err, errcode.Internal)
	}
	return l, nil
}
func (u LibraryUC) Save(ctx context.Context, uid uuid.UUID, l mc.Library) (mc.Library, error) {
	if !l.Normalize() || l.Version >= 2147483647 {
		return mc.Library{}, apperr.New(errcode.Param, "library")
	}
	for _, p := range l.Projects {
		id, err := uuid.Parse(p.ID)
		if err != nil || id.String() != p.ID || id == uuid.Nil {
			return mc.Library{}, apperr.New(errcode.Param, "projectId")
		}
	}
	var v mc.Library
	err := u.WithTx(ctx, func(tx LibraryTx) error {
		// 指派與建立即時會議先取得共享鎖。等待它們提交後，解除關聯才會看見所有新指派。
		if err := tx.LockLibrary(ctx, uid); err != nil {
			return err
		}
		var err error
		v, err = tx.SaveLibrary(ctx, uid.String(), l)
		return err
	})
	if errors.Is(err, mc.ErrLibraryChanged) {
		return v, apperr.New(errcode.Conflict)
	}
	if err != nil {
		return v, apperr.Wrap(err, errcode.Internal)
	}
	return v, nil
}

func (u LibraryUC) CheckProject(ctx context.Context, uid uuid.UUID, project string) error {
	if project == "" {
		return nil
	}
	l, err := u.Read(ctx, uid)
	if err != nil {
		return err
	}
	if _, ok := l.Find(project); !ok {
		return apperr.New(errcode.NotFound)
	}
	return nil
}
func (u LibraryUC) Assign(ctx context.Context, uid, id uuid.UUID, project string) error {
	if err := u.CheckProject(ctx, uid, project); err != nil {
		return err
	}
	err := u.Repo.Assign(ctx, id, uid, project)
	if errors.Is(err, meeting.ErrNotFound) {
		return apperr.New(errcode.NotFound)
	}
	if err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	return nil
}

// List 只提供給辨識、摘要、AI 校正及即時助理。一般會前資料 CRUD 仍只操作單場實體。
func (u LibraryUC) List(ctx context.Context, id, uid uuid.UUID) ([]mc.Context, error) {
	cs, err := u.Contexts.List(ctx, id, uid)
	if err != nil {
		return nil, err
	}
	l, err := u.Read(ctx, uid)
	if err != nil {
		return nil, err
	}
	var pid string
	if len(l.Projects) > 0 {
		pid, err = u.Repo.Project(ctx, id, uid)
		if err != nil {
			return nil, apperr.Wrap(err, errcode.Internal)
		}
	}
	return append(l.Backgrounds(pid), cs...), nil
}

func (u LibraryUC) RemoveAudio(ctx context.Context, uid, id uuid.UUID) error {
	m, err := u.Repo.GetForUser(ctx, id, uid)
	if errors.Is(err, meeting.ErrNotFound) {
		return apperr.New(errcode.NotFound)
	}
	if err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	if m.Status != meeting.StatusCompleted {
		return apperr.New(errcode.Conflict)
	}
	if m.AudioGCSPath == "" {
		return nil
	}
	// 與建立校正共用會議列鎖。外部儲存清理在 transaction 完成後才執行。
	var path string
	err = u.WithTx(ctx, func(tx LibraryTx) error {
		if e := tx.LockAudio(ctx, id, uid); e != nil {
			return e
		}
		var e error
		path, e = tx.ClaimAudio(ctx, id, uid)
		return e
	})
	if errors.Is(err, meeting.ErrNotFound) {
		return apperr.New(errcode.NotFound)
	}
	if errors.Is(err, meeting.ErrStatusConflict) {
		return apperr.New(errcode.Conflict)
	}
	if err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	if err = u.Storage.Delete(ctx, path); err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	if err = u.Repo.FinishAudio(ctx, id, uid, path); err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	return nil
}

func (u LibraryUC) SweepAudio(ctx context.Context) {
	if err := u.Repo.CleanStaleTemporary(ctx); err != nil {
		slog.WarnContext(ctx, "temporary.expiration_failed")
	}
	jobs, err := u.Repo.Expired(ctx)
	if err != nil {
		slog.WarnContext(ctx, "audio.expiration_failed")
		return
	}
	for _, job := range jobs {
		if ctx.Err() != nil {
			return
		}
		if err := u.RemoveAudio(ctx, job.UserID, job.ID); err != nil {
			slog.WarnContext(ctx, "audio.removal_failed", "meeting_id", job.ID)
		}
	}
}

func (u LibraryUC) History(ctx context.Context, uid uuid.UUID, pid string) ([]meeting.HistoryEntry, error) {
	if pid == "" {
		return nil, apperr.New(errcode.Param, "projectId")
	}
	if err := u.CheckProject(ctx, uid, pid); err != nil {
		return nil, err
	}
	entries, err := u.Repo.History(ctx, uid, pid)
	if err != nil {
		return nil, apperr.Wrap(err, errcode.Internal)
	}
	return entries, nil
}

// Vocabulary 逐句翻譯只帶詞彙，不附上專案背景或會議內容。
func (u LibraryUC) Vocabulary(ctx context.Context, uid uuid.UUID, projectID string) (string, error) {
	l, err := u.Read(ctx, uid)
	if err != nil {
		return "", err
	}
	var terms []mc.Context
	for _, c := range l.Backgrounds(projectID) {
		if len(c.Keyterms) > 0 {
			terms = append(terms, c)
		}
	}
	return mc.PromptBlock(terms), nil
}
