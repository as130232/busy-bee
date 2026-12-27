package llm

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"google.golang.org/genai"

	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

type testUsage struct {
	owner  string
	count  user.ModelUsage
	writes int
}

func (s *testUsage) RecordGeneration(_ context.Context, owner, _ string, m user.ModelUsage) error {
	s.owner = owner
	s.count = m
	s.writes++
	return errors.New("offline")
}
func TestMeterFallbackAndMissingOwner(t *testing.T) {
	s := &testUsage{}
	c := GeminiClient{model: "old", fallback: "new", meter: s, gen: func(ctx context.Context, model string, _ []*genai.Content, _ *genai.GenerateContentConfig) (*genai.GenerateContentResponse, error) {
		if model == "old" {
			return nil, genai.APIError{Code: 404}
		}
		return &genai.GenerateContentResponse{UsageMetadata: &genai.GenerateContentResponseUsageMetadata{PromptTokenCount: 4, CandidatesTokenCount: 8, ThoughtsTokenCount: 3}}, nil
	}}
	id := uuid.New()
	for _, ctx := range []context.Context{context.Background(), user.WithID(context.Background(), id)} {
		resp, err := c.generateContent(ctx, "sample", nil, true)
		if resp == nil || err != nil {
			t.Fatal("meter failure must not fail generation")
		}
	}
	if s.writes != 1 || s.owner != id.String() || s.count.Model != "new" || s.count.InputTokens != 4 || s.count.OutputTokens != 11 {
		t.Fatalf("%+v", s)
	}
}
