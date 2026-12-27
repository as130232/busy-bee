package user

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

type UsageUC struct {
	Store user.UsageStore
	Live  interface {
		SumLiveSecondsSince(context.Context, uuid.UUID, time.Time) (int64, error)
	}
}

type Monthly struct {
	Month       string            `json:"month"`
	LiveSeconds int64             `json:"liveSeconds"`
	Models      []user.ModelUsage `json:"models"`
}

func (uc UsageUC) Execute(ctx context.Context, now time.Time) (Monthly, error) {
	id, ok := user.IDFrom(ctx)
	if !ok {
		return Monthly{}, apperr.New(errcode.Unauthorized)
	}
	start := user.MonthStart(now)
	month := start.Format("2006-01")
	models, err := uc.Store.ListGeneration(ctx, id.String(), month)
	if err != nil {
		return Monthly{}, apperr.Wrap(err, errcode.Internal)
	}
	seconds, err := uc.Live.SumLiveSecondsSince(ctx, id, start)
	if err != nil {
		return Monthly{}, apperr.Wrap(err, errcode.Internal)
	}
	return Monthly{Month: month, LiveSeconds: seconds, Models: models}, nil
}
