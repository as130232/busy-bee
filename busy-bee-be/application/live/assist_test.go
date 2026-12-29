package live

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/google/uuid"
)

type advisorStub struct {
	request live.AssistInput
	failure error
}

func (a *advisorStub) Assist(_ context.Context, r live.AssistInput) (string, error) {
	a.request = r
	return "建議", a.failure
}

func (a *advisorStub) AssistStream(_ context.Context, r live.AssistInput, onChunk func(string)) (string, error) {
	a.request = r
	if a.failure != nil {
		return "", a.failure
	}
	onChunk("建")
	onChunk("議")
	return "建議", nil
}

func TestAssistReplyLangAndTone(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	m := e.liveMeeting()
	a := &advisorStub{}
	e.uc.d.Advisor = a
	step := func() { e.now = e.now.Add(3e9) }
	if _, err := e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "reply-en", Text: "hi"}); err != nil {
		t.Fatal(err)
	}
	if a.request.Mode != "reply" || a.request.ReplyLang != "en" {
		t.Fatalf("reply-en 應轉成 reply+en：%+v", a.request)
	}
	step()
	if _, err := e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "reply", Text: "hi", ReplyLang: "zh", Tone: "decline"}); err != nil {
		t.Fatal(err)
	}
	if a.request.ReplyLang != "" || a.request.Tone != "decline" {
		t.Fatalf("zh 應正規化為空、tone 保留：%+v", a.request)
	}
	step()
	if _, err := e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "risks", Text: "hi", ReplyLang: "en", Tone: "formal"}); err != nil {
		t.Fatal(err)
	}
	if a.request.ReplyLang != "" || a.request.Tone != "" {
		t.Fatalf("非 reply 模式應清掉 replyLang/tone：%+v", a.request)
	}
	for _, in := range []live.AssistInput{
		{Mode: "reply", Text: "hi", ReplyLang: "ja"},
		{Mode: "reply", Text: "hi", Tone: "rude"},
	} {
		step()
		_, err := e.uc.Assist(ctx, e.user, m.ID, in)
		wantCode(t, err, errcode.Param)
	}
}

func TestAssistStream(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	m := e.liveMeeting()
	a := &advisorStub{}
	e.uc.d.Advisor = a
	var got []string
	collect := func(s string) { got = append(got, s) }
	err := e.uc.AssistStream(ctx, e.user, m.ID, live.AssistInput{Mode: "reply-en", Text: "hi"}, collect)
	if err != nil || strings.Join(got, "|") != "建|議" || a.request.ReplyLang != "en" {
		t.Fatalf("err %v chunks %v req %+v", err, got, a.request)
	}
	got = nil
	for _, mode := range []string{"translate-zh", "ask", "document"} {
		err = e.uc.AssistStream(ctx, e.user, m.ID, live.AssistInput{Mode: mode, Text: "hi", Instruction: "q"}, collect)
		wantCode(t, err, errcode.Param)
	}
	err = e.uc.AssistStream(ctx, uuid.New(), m.ID, live.AssistInput{Mode: "reply", Text: "hi"}, collect)
	wantCode(t, err, errcode.NotFound)
	e.now = e.now.Add(3e9)
	a.failure = errors.New("provider failed")
	err = e.uc.AssistStream(ctx, e.user, m.ID, live.AssistInput{Mode: "reply", Text: "hi"}, collect)
	wantCode(t, err, errcode.Internal)
	if len(got) != 0 {
		t.Fatalf("驗證或失敗時不應送出文字：%v", got)
	}
}

func TestAssistScopeAndCooldown(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	m := e.liveMeeting()
	a := &advisorStub{}
	e.uc.d.Advisor = a
	e.ctxs.list = []mc.Context{{Title: "產品規格", Content: "只供理解"}}
	reply := live.AssistInput{Mode: "reply", Text: "對方的問題"}
	_, err := e.uc.Assist(ctx, uuid.New(), m.ID, reply)
	wantCode(t, err, errcode.NotFound)
	if a.request.Text != "" {
		t.Fatal("foreign meeting reached AI")
	}
	ans, err := e.uc.Assist(ctx, e.user, m.ID, reply)
	if err != nil || ans != "建議" || !strings.Contains(a.request.Background, "只供理解") {
		t.Fatalf("unexpected reply %v", err)
	}
	_, err = e.uc.Assist(ctx, e.user, m.ID, reply)
	wantCode(t, err, errcode.TooManyRequests)
	_, err = e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "translate-zh", Text: "hello"})
	if err != nil || a.request.Background != "" || a.request.Text != "hello" {
		t.Fatalf("translation not isolated: %v", err)
	}
}

func TestAssistCompletedAndValidation(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	a := &advisorStub{}
	e.uc.d.Advisor = a
	m := e.repo.put(meeting.Meeting{UserID: e.user, Status: meeting.StatusCompleted, Transcript: "完整會議"})
	for _, in := range []live.AssistInput{
		{Mode: "other", Text: "a"}, {Mode: "translate-en"}, {Mode: "document"},
		{Mode: "ask", Text: "選段"}, {Mode: "reply", Text: strings.Repeat("甲", 12001)},
		{Mode: "document", Instruction: strings.Repeat("a", 1001)},
	} {
		_, err := e.uc.Assist(ctx, e.user, m.ID, in)
		wantCode(t, err, errcode.Param)
	}
	_, err := e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "document", Instruction: "ADR"})
	if err != nil || a.request.Text != "完整會議" {
		t.Fatalf("missing transcript %v", err)
	}
	e.now = e.now.Add(3e9)
	a.failure = errors.New("provider failed")
	_, err = e.uc.Assist(ctx, e.user, m.ID, live.AssistInput{Mode: "ask", Text: "選段", Instruction: "細節？"})
	wantCode(t, err, errcode.Internal)
	if a.request.Text != "選段" {
		t.Fatal("selected text was replaced")
	}
}
