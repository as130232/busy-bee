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
	resp, err := c.gen(ctx, model, contents, contextConfig(ctx, model, jsonOut))
	if err != nil || resp == nil {
		return resp, err
	}
	c.recordUsage(ctx, model, resp.UsageMetadata)
	return resp, nil
}

// recordUsage 寫入單次生成的 token 用量；無計量資料、未設定 meter 或無使用者時略過。
func (c *GeminiClient) recordUsage(ctx context.Context, model string, m *genai.GenerateContentResponseUsageMetadata) {
	owner, ok := user.IDFrom(ctx)
	if m == nil || c.meter == nil || !ok {
		return
	}
	usage := user.ModelUsage{Model: model, Requests: 1, InputTokens: int64(m.PromptTokenCount) + int64(m.ToolUsePromptTokenCount), OutputTokens: int64(m.CandidatesTokenCount) + int64(m.ThoughtsTokenCount)}
	month := user.MonthStart(time.Now()).Format("2006-01")
	record, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
	defer cancel()
	if e := c.meter.RecordGeneration(record, owner.String(), month, usage); e != nil {
		slog.WarnContext(ctx, "llm.usage_unavailable", "model", model)
	}
}
