package llm

import (
	"context"
	"strings"
	"testing"

	"google.golang.org/genai"

	dm "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
)

func TestRewriteSummaryPromptAndJSON(t *testing.T) {
	c := GeminiClient{model: "fake", gen: func(_ context.Context, _ string, contents []*genai.Content, cfg *genai.GenerateContentConfig) (*genai.GenerateContentResponse, error) {
		prompt := contents[0].Parts[0].Text
		if cfg.ResponseMIMEType != "application/json" || !strings.Contains(prompt, `"instruction":"列出決議"`) || !strings.Contains(prompt, "[t=0]") || strings.Contains(prompt, "{{INPUT}}") {
			t.Fatal("missing rewrite input")
		}
		return &genai.GenerateContentResponse{Candidates: []*genai.Candidate{{Content: genai.NewContentFromText(`{"summary":"驗收","sections":[{"type":"topics","title":"重點","items":[{"text":"本週","startMs":0}]}]}`, genai.RoleModel)}}}, nil
	}}
	d, err := c.RewriteSummary(context.Background(), dm.RewriteInput{Transcript: "[t=0] 本週驗收", Instruction: "列出決議"})
	if err != nil || !d.Valid() || d.Sections[0].Items[0].StartMs == nil {
		t.Fatal(d, err)
	}
}
