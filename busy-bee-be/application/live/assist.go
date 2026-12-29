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

// streamModes 可用串流回傳的建議類模式（翻譯、問答、草稿仍走一次回傳）。
var streamModes = map[string]bool{"reply": true, "follow-up": true, "risks": true, "explain": true, "closing": true, "coach": true}

// replyTones reply 可用的語氣；空字串為一般。
var replyTones = map[string]bool{"": true, "formal": true, "casual": true, "decline": true, "stall": true}

// Assist 即時輔助與會後草稿不寫回事實紀錄。翻譯不傳送完整背景或其他講者發言。
func (uc *UseCases) Assist(ctx context.Context, uid, id uuid.UUID, in live.AssistInput) (string, error) {
	in, err := uc.prepareAssist(ctx, uid, id, in)
	if err != nil {
		return "", err
	}
	out, err := uc.d.Advisor.Assist(ctx, in)
	if err != nil {
		return "", apperr.Wrap(err, errcode.Internal)
	}
	return strings.TrimSpace(out), nil
}

// AssistStream 同 Assist，但邊產生邊以 onChunk 回傳（只限建議類模式）。
// 驗證、權限、限流失敗時不會呼叫 onChunk，呼叫端可據此決定回一般錯誤或串流內錯誤事件。
func (uc *UseCases) AssistStream(ctx context.Context, uid, id uuid.UUID, in live.AssistInput, onChunk func(string)) error {
	if !streamModes[in.Mode] && in.Mode != "reply-en" {
		return apperr.New(errcode.Param, "mode")
	}
	in, err := uc.prepareAssist(ctx, uid, id, in)
	if err != nil {
		return err
	}
	out, err := uc.d.Advisor.AssistStream(ctx, in, onChunk)
	if err != nil {
		return apperr.Wrap(err, errcode.Internal)
	}
	if strings.TrimSpace(out) == "" {
		return apperr.New(errcode.Internal)
	}
	return nil
}

// prepareAssist 驗證輸入、確認擁有者與狀態、套用限流並補上背景資料。
func (uc *UseCases) prepareAssist(ctx context.Context, uid, id uuid.UUID, in live.AssistInput) (live.AssistInput, error) {
	translate := false
	in.Text = strings.TrimSpace(in.Text)
	in.Instruction = strings.TrimSpace(in.Instruction)
	in.Background = ""
	if in.Mode == "reply-en" { // 舊版前端相容
		in.Mode, in.ReplyLang = "reply", "en"
	}
	if in.Mode == "reply" {
		if in.ReplyLang == "zh" {
			in.ReplyLang = ""
		}
		if in.ReplyLang != "" && in.ReplyLang != "en" {
			return in, apperr.New(errcode.Param, "replyLang")
		}
		if !replyTones[in.Tone] {
			return in, apperr.New(errcode.Param, "tone")
		}
	} else {
		in.ReplyLang, in.Tone = "", ""
	}
	switch in.Mode {
	case "translate-zh", "translate-en":
		translate = true
	case "reply", "follow-up", "risks", "explain", "closing", "coach":
	case "ask", "document":
		if in.Instruction == "" {
			return in, apperr.New(errcode.Param, "instruction")
		}
	default:
		return in, apperr.New(errcode.Param, "mode")
	}
	if utf8.RuneCountInString(in.Text) > 12000 || utf8.RuneCountInString(in.Instruction) > 1000 {
		return in, apperr.New(errcode.Param, "text")
	}
	m, err := uc.getMeeting(ctx, uid, id)
	if err != nil {
		return in, err
	}
	if m.Status != meeting.StatusLive && m.Status != meeting.StatusCompleted {
		return in, apperr.New(errcode.Conflict)
	}
	if in.Text == "" && m.Status == meeting.StatusCompleted && (in.Mode == "ask" || in.Mode == "document") {
		in.Text = meeting.TimestampedTranscript(m.TranscriptSegments, m.Transcript)
		if utf8.RuneCountInString(in.Text) > 200000 {
			return in, apperr.New(errcode.RequestTooLarge)
		}
	}
	if in.Text == "" {
		return in, apperr.New(errcode.Param, "text")
	}
	limit := uc.advice
	if translate {
		limit = uc.translations
	}
	if !limit.allow(uid, uc.d.Now()) {
		return in, apperr.New(errcode.TooManyRequests)
	}
	if translate && uc.d.Projects != nil {
		in.Background, err = uc.d.Projects.Vocabulary(ctx, uid, m.ProjectID)
		if err != nil {
			return in, err
		}
	}
	if !translate && in.Mode != "coach" && in.Mode != "ask" {
		in.Background, err = uc.background(ctx, m)
		if err != nil {
			return in, err
		}
	}
	return in, nil
}
