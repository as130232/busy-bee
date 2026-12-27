package llm

import (
	"context"
	"encoding/json"

	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
)

func (c *GeminiClient) Assist(ctx context.Context, in live.AssistInput) (string, error) {
	const template = "prompts/assist.md"
	b, err := json.Marshal(struct {
		live.AssistInput
		Background string `json:"background,omitempty"`
	}{in, in.Background})
	if err != nil {
		return "", err
	}
	prompt, err := renderTemplate(template, map[string]string{"INPUT": string(b)})
	if err != nil {
		return "", err
	}
	return c.complete(ctx, template, prompt)
}
