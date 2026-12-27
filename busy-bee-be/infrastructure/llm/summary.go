package llm

import (
	"context"
	"encoding/json"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
)

func (c *GeminiClient) RewriteSummary(ctx context.Context, in meeting.RewriteInput) (meeting.SummaryDocument, error) {
	const path = "prompts/rewrite_summary.md"
	raw, err := json.Marshal(in)
	if err != nil {
		return meeting.SummaryDocument{}, err
	}
	prompt, err := renderTemplate(path, map[string]string{"INPUT": string(raw)})
	if err != nil {
		return meeting.SummaryDocument{}, err
	}
	text, err := c.completeJSON(ctx, path, prompt)
	if err != nil {
		return meeting.SummaryDocument{}, err
	}
	var doc meeting.SummaryDocument
	if err = json.Unmarshal([]byte(stripJSONFence(text)), &doc); err != nil {
		return meeting.SummaryDocument{}, err
	}
	return doc, nil
}
