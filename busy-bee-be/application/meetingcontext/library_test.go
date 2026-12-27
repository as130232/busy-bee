package meetingcontext

import (
	"context"
	"errors"
	"testing"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/google/uuid"
)

type memoryLibrary struct {
	LibraryRepository
	owner                                   uuid.UUID
	id                                      uuid.UUID
	locked, claimed, finished, active, fail bool
}

func (r *memoryLibrary) GetForUser(_ context.Context, id, uid uuid.UUID) (meeting.Meeting, error) {
	if r.owner != uid || r.id != id {
		return meeting.Meeting{}, meeting.ErrNotFound
	}
	path := "saved"
	if r.finished {
		path = ""
	}
	return meeting.Meeting{ID: id, UserID: uid, Status: meeting.StatusCompleted, AudioGCSPath: path}, nil
}
func (r *memoryLibrary) LockLibrary(_ context.Context, uid uuid.UUID) error {
	if uid != r.owner {
		return errors.New("wrong owner")
	}
	r.locked = true
	return nil
}
func (r *memoryLibrary) LockAudio(_ context.Context, id, uid uuid.UUID) error {
	r.locked = true
	return nil
}
func (r *memoryLibrary) ClaimAudio(_ context.Context, id, uid uuid.UUID) (string, error) {
	if !r.locked || r.active {
		return "", meeting.ErrStatusConflict
	}
	r.claimed = true
	return "saved", nil
}
func (r *memoryLibrary) FinishAudio(_ context.Context, id, uid uuid.UUID, path string) error {
	if path != "saved" || id != r.id || uid != r.owner {
		return errors.New("wrong object")
	}
	r.finished = true
	return nil
}
func (r *memoryLibrary) Delete(_ context.Context, path string) error {
	if r.locked || r.fail || !r.claimed {
		return errors.New("delete failed")
	}
	return nil
}
func (r *memoryLibrary) CleanStaleTemporary(context.Context) error { return nil }
func (r *memoryLibrary) Expired(context.Context) ([]meeting.Meeting, error) {
	return []meeting.Meeting{{ID: r.id, UserID: r.owner}}, nil
}
func (r *memoryLibrary) SaveLibrary(_ context.Context, owner string, l mc.Library) (mc.Library, error) {
	if !r.locked {
		return l, errors.New("missing library lock")
	}
	return l, mc.ErrLibraryChanged
}
func (r *memoryLibrary) ReadLibrary(_ context.Context, owner string) (mc.Library, error) {
	if owner != r.owner.String() {
		return mc.Library{}, errors.New("wrong scope")
	}
	return mc.Library{Projects: []mc.Project{{ID: "p"}}}, nil
}
func TestRemoveAudioRetry(t *testing.T) {
	r := &memoryLibrary{owner: uuid.New(), id: uuid.New()}
	u := LibraryUC{Repo: r, Storage: r, WithTx: func(_ context.Context, fn func(LibraryTx) error) error {
		defer func() { r.locked = false }()
		return fn(r)
	}}
	ctx := context.Background()
	wantCode(t, u.RemoveAudio(ctx, uuid.New(), r.id), errcode.NotFound)
	r.active = true
	wantCode(t, u.RemoveAudio(ctx, r.owner, r.id), errcode.Conflict)
	if r.claimed {
		t.Fatal("claimed during correction")
	}
	r.active = false
	r.fail = true
	wantCode(t, u.RemoveAudio(ctx, r.owner, r.id), errcode.Internal)
	if !r.claimed || r.finished {
		t.Fatal("lost deletion retry")
	}
	r.fail = false
	u.SweepAudio(ctx)
	if !r.finished {
		t.Fatal("cleanup retry did not complete")
	}
	if err := u.RemoveAudio(ctx, r.owner, r.id); err != nil {
		t.Fatal(err)
	}
}
func TestLibraryVersionAndScope(t *testing.T) {
	r := &memoryLibrary{owner: uuid.New()}
	u := LibraryUC{Repo: r, WithTx: func(_ context.Context, fn func(LibraryTx) error) error {
		defer func() { r.locked = false }()
		return fn(r)
	}}
	ctx := context.Background()
	_, err := u.Save(ctx, r.owner, mc.Library{Retention: "week", Terms: []mc.Term{}, Projects: []mc.Project{}})
	wantCode(t, err, errcode.Conflict)
	wantCode(t, u.Assign(ctx, r.owner, uuid.New(), "other"), errcode.NotFound)
	if err := u.CheckProject(ctx, r.owner, "p"); err != nil {
		t.Fatal(err)
	}
}
