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
