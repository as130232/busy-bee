package llm

import (
	"context"
	"iter"
	"strings"
	"testing"

	"google.golang.org/genai"

	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
)

func textResp(t string) *genai.GenerateContentResponse {
	return &genai.GenerateContentResponse{Candidates: []*genai.Candidate{{Content: genai.NewContentFromText(t, genai.RoleModel)}}}
}

type streamGen struct {
	models []string
	cfg    *genai.GenerateContentConfig
	prompt string
	fail   map[string]error
	chunks []string
}

func (s *streamGen) gen(_ context.Context, model string, contents []*genai.Content, cfg *genai.GenerateContentConfig) iter.Seq2[*genai.GenerateContentResponse, error] {
	s.models = append(s.models, model)
	s.cfg = cfg
	s.prompt = contents[0].Parts[0].Text
	return func(yield func(*genai.GenerateContentResponse, error) bool) {
		if err := s.fail[model]; err != nil {
			yield(nil, err)
			return
		}
		for _, c := range s.chunks {
			if !yield(textResp(c), nil) {
				return
			}
		}
	}
}

func TestAssistStreamReplyChunksAndFastThinking(t *testing.T) {
	s := &streamGen{chunks: []string{"Sure.", "\n\n中文：好的。"}}
	c := &GeminiClient{model: "gemini-3-flash-preview", genStream: s.gen}
	var got []string
	out, err := c.AssistStream(context.Background(), live.AssistInput{Mode: "reply", Text: "hi", ReplyLang: "en", Tone: "formal"}, func(t string) { got = append(got, t) })
	if err != nil || out != "Sure.\n\n中文：好的。" || len(got) != 2 {
		t.Fatalf("out %q chunks %v err %v", out, got, err)
	}
	if s.cfg == nil || s.cfg.ThinkingConfig.ThinkingLevel != genai.ThinkingLevelMinimal {
		t.Errorf("reply 應用 minimal thinking：%+v", s.cfg)
	}
	for _, want := range []string{`"replyLang":"en"`, `"tone":"formal"`} {
		if !strings.Contains(s.prompt, want) {
			t.Errorf("prompt missing %s", want)
		}
	}
	s.chunks = []string{"x"}
	if _, err := c.AssistStream(context.Background(), live.AssistInput{Mode: "risks", Text: "hi"}, func(string) {}); err != nil {
		t.Fatal(err)
	}
	if s.cfg.ThinkingConfig.ThinkingLevel != genai.ThinkingLevelLow {
		t.Errorf("非 reply 模式維持 low：%v", s.cfg.ThinkingConfig.ThinkingLevel)
	}
}

func TestAssistStreamFallbackAndEmpty(t *testing.T) {
	s := &streamGen{chunks: []string{"ok"}, fail: map[string]error{"gemini-3-flash-preview": genai.APIError{Code: 404}}}
	c := &GeminiClient{model: "gemini-3-flash-preview", fallback: "gemini-3.5-flash", genStream: s.gen}
	out, err := c.AssistStream(context.Background(), live.AssistInput{Mode: "reply", Text: "hi"}, func(string) {})
	if err != nil || out != "ok" || strings.Join(s.models, ",") != "gemini-3-flash-preview,gemini-3.5-flash" {
		t.Fatalf("out %q err %v models %v", out, err, s.models)
	}
	s = &streamGen{}
	c = &GeminiClient{model: "m", genStream: s.gen}
	if _, err := c.AssistStream(context.Background(), live.AssistInput{Mode: "reply", Text: "hi"}, func(string) {}); err == nil {
		t.Error("空回應應視為錯誤")
	}
}
