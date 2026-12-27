package user

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

type meterStub struct {
	user.UsageStore
	t     *testing.T
	owner uuid.UUID
}

func (s meterStub) ListGeneration(_ context.Context, owner, month string) ([]user.ModelUsage, error) {
	if owner != s.owner.String() || month != "2027-01" {
		s.t.Fatal(owner, month)
	}
	return []user.ModelUsage{}, nil
}
func (s meterStub) SumLiveSecondsSince(_ context.Context, id uuid.UUID, dt time.Time) (int64, error) {
	if id != s.owner || dt.UTC().Format(time.RFC3339) != "2026-12-31T16:00:00Z" {
		s.t.Fatal(dt)
	}
	return 65, nil
}
func TestMonthlyUsage(t *testing.T) {
	s := meterStub{t: t, owner: uuid.New()}
	uc := UsageUC{Store: s, Live: s}
	now := time.Date(2026, 12, 31, 16, 1, 0, 0, time.UTC)
	if _, err := uc.Execute(context.Background(), now); err == nil {
		t.Fatal("owner required")
	}
	if got, err := uc.Execute(user.WithID(context.Background(), s.owner), now); err != nil || got.LiveSeconds != 65 {
		t.Fatal(got, err)
	}
}
