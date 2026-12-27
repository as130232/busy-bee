package db

import (
	"context"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
)

func (r *UserRepo) RecordGeneration(ctx context.Context, owner, month string, m user.ModelUsage) error {
	id, err := uuid.Parse(owner)
	if err != nil {
		return err
	}
	return r.q.RecordGeneration(ctx, sqlcgen.RecordGenerationParams{UserID: id, MonthKey: month, Model: m.Model, InputTokens: m.InputTokens, OutputTokens: m.OutputTokens})
}

func (r *UserRepo) ListGeneration(ctx context.Context, owner, month string) ([]user.ModelUsage, error) {
	id, err := uuid.Parse(owner)
	if err != nil {
		return nil, err
	}
	rows, err := r.q.ListGeneration(ctx, sqlcgen.ListGenerationParams{UserID: id, MonthKey: month})
	if err != nil {
		return nil, err
	}
	models := make([]user.ModelUsage, 0, len(rows))
	for _, m := range rows {
		models = append(models, user.ModelUsage{Model: m.Model, Requests: m.Requests, InputTokens: m.InputTokens, OutputTokens: m.OutputTokens})
	}
	return models, nil
}
