package llm

import (
	"context"
	"log/slog"
	"time"

	"google.golang.org/genai"

	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

type usageWriter interface {
	RecordGeneration(context.Context, string, string, user.ModelUsage) error
}

func WithUsage(meter usageWriter) Option {
	return func(c *GeminiClient) { c.meter = meter }
}

// 只記錄 SDK 回傳的計量，主模型與備援模型分開統計。計量失敗不得重送生成請求。
func (c *GeminiClient) generateMetered(ctx context.Context, model string, contents []*genai.Content, jsonOut bool) (*genai.GenerateContentResponse, error) {
	resp, err := c.gen(ctx, model, contents, buildConfig(model, jsonOut))
	owner, ok := user.IDFrom(ctx)
	if err != nil || resp == nil || resp.UsageMetadata == nil || c.meter == nil || !ok {
		return resp, err
	}
	m := resp.UsageMetadata
	usage := user.ModelUsage{Model: model, Requests: 1, InputTokens: int64(m.PromptTokenCount) + int64(m.ToolUsePromptTokenCount), OutputTokens: int64(m.CandidatesTokenCount) + int64(m.ThoughtsTokenCount)}
	month := user.MonthStart(time.Now()).Format("2006-01")
	record, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
	defer cancel()
	if e := c.meter.RecordGeneration(record, owner.String(), month, usage); e != nil {
		slog.WarnContext(ctx, "llm.usage_unavailable", "model", model)
	}
	return resp, nil
}
