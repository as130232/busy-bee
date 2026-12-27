package user

import (
	"context"
	"time"
)

type ModelUsage struct {
	Model        string `json:"model"`
	Requests     int64  `json:"requests"`
	InputTokens  int64  `json:"inputTokens"`
	OutputTokens int64  `json:"outputTokens"`
}

type UsageStore interface {
	RecordGeneration(ctx context.Context, owner string, month string, counts ModelUsage) error
	ListGeneration(ctx context.Context, owner string, month string) ([]ModelUsage, error)
}

func MonthStart(now time.Time) time.Time {
	loc := time.FixedZone("Asia/Taipei", 8*3600)
	local := now.In(loc)
	return time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, loc)
}
