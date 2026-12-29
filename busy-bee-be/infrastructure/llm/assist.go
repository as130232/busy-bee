package llm

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"

	"google.golang.org/genai"

	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
)

const assistTemplate = "prompts/assist.md"

var _ live.Advisor = (*GeminiClient)(nil)

func (c *GeminiClient) Assist(ctx context.Context, in live.AssistInput) (string, error) {
	prompt, err := assistPrompt(in)
	if err != nil {
		return "", err
	}
	if in.Mode == "reply" {
		ctx = withFastThinking(ctx)
	}
	return c.complete(ctx, assistTemplate, prompt)
}

// AssistStream 串流產生即時建議；主模型不存在且尚未送出任何文字時改用備援模型。
func (c *GeminiClient) AssistStream(ctx context.Context, in live.AssistInput, onChunk func(string)) (string, error) {
	prompt, err := assistPrompt(in)
	if err != nil {
		return "", err
	}
	if in.Mode == "reply" {
		ctx = withFastThinking(ctx)
	}
	contents := genai.Text(prompt)
	out, sent, err := c.streamMetered(ctx, c.model, contents, onChunk)
	if err != nil && !sent && c.fallback != "" && c.fallback != c.model && isModelNotFound(err) {
		slog.WarnContext(ctx, "llm.model_fallback", "label", assistTemplate, "model", c.model, "fallback", c.fallback, "err", err)
		out, _, err = c.streamMetered(ctx, c.fallback, contents, onChunk)
	}
	if err != nil {
		return out, fmt.Errorf("llm.stream %s: %w", assistTemplate, err)
	}
	if strings.TrimSpace(out) == "" {
		return "", fmt.Errorf("llm.stream %s: empty response", assistTemplate)
	}
	return out, nil
}

// streamMetered 逐段轉送文字並於結束時記錄用量（串流的計量在最後一段回應）。sent 表示是否已送出任何文字。
func (c *GeminiClient) streamMetered(ctx context.Context, model string, contents []*genai.Content, onChunk func(string)) (string, bool, error) {
	var b strings.Builder
	var usage *genai.GenerateContentResponseUsageMetadata
	for resp, err := range c.genStream(ctx, model, contents, contextConfig(ctx, model, false)) {
		if err != nil {
			c.recordUsage(ctx, model, usage)
			return b.String(), b.Len() > 0, err
		}
		if resp == nil {
			continue
		}
		if resp.UsageMetadata != nil {
			usage = resp.UsageMetadata
		}
		if t := resp.Text(); t != "" {
			b.WriteString(t)
			onChunk(t)
		}
	}
	c.recordUsage(ctx, model, usage)
	return b.String(), b.Len() > 0, nil
}

func assistPrompt(in live.AssistInput) (string, error) {
	b, err := json.Marshal(struct {
		live.AssistInput
		Background string `json:"background,omitempty"`
	}{in, in.Background})
	if err != nil {
		return "", err
	}
	return renderTemplate(assistTemplate, map[string]string{"INPUT": string(b)})
}
