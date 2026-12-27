package live

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/google/uuid"
)

// Assist 即時輔助與會後草稿不寫回事實紀錄。翻譯不傳送完整背景或其他講者發言。
func (uc *UseCases) Assist(ctx context.Context, uid, id uuid.UUID, in live.AssistInput) (string, error) {
	translate := false
	in.Text = strings.TrimSpace(in.Text)
	in.Instruction = strings.TrimSpace(in.Instruction)
	in.Background = ""
	switch in.Mode {
	case "translate-zh", "translate-en":
		translate = true
	case "reply", "reply-en", "follow-up", "risks", "explain", "closing", "coach":
	case "ask", "document":
		if in.Instruction == "" {
			return "", apperr.New(errcode.Param, "instruction")
		}
	default:
		return "", apperr.New(errcode.Param, "mode")
	}
	if utf8.RuneCountInString(in.Text) > 12000 || utf8.RuneCountInString(in.Instruction) > 1000 {
		return "", apperr.New(errcode.Param, "text")
	}
	m, err := uc.getMeeting(ctx, uid, id)
	if err != nil {
		return "", err
	}
	if m.Status != meeting.StatusLive && m.Status != meeting.StatusCompleted {
		return "", apperr.New(errcode.Conflict)
	}
	if in.Text == "" && m.Status == meeting.StatusCompleted && (in.Mode == "ask" || in.Mode == "document") {
		in.Text = meeting.TimestampedTranscript(m.TranscriptSegments, m.Transcript)
		if utf8.RuneCountInString(in.Text) > 200000 {
			return "", apperr.New(errcode.RequestTooLarge)
		}
	}
	if in.Text == "" {
		return "", apperr.New(errcode.Param, "text")
	}
	limit := uc.advice
	if translate {
		limit = uc.translations
	}
	if !limit.allow(uid, uc.d.Now()) {
		return "", apperr.New(errcode.TooManyRequests)
	}
	if translate && uc.d.Projects != nil {
		in.Background, err = uc.d.Projects.Vocabulary(ctx, uid, m.ProjectID)
		if err != nil {
			return "", err
		}
	}
	if !translate && in.Mode != "coach" && in.Mode != "ask" {
		in.Background, err = uc.background(ctx, m)
		if err != nil {
			return "", err
		}
	}
	out, err := uc.d.Advisor.Assist(ctx, in)
	if err != nil {
		return "", apperr.Wrap(err, errcode.Internal)
	}
	return strings.TrimSpace(out), nil
}
