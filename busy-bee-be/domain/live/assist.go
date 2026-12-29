package live

import "context"

// AssistInput 即時輔助請求。ReplyLang / Tone 只用於 reply：ReplyLang 為 zh（預設）或 en，
// en 時回覆附繁中翻譯；Tone 為空（一般）或 formal / casual / decline / stall。
type AssistInput struct {
	Mode        string `json:"mode"`
	Text        string `json:"text"`
	Instruction string `json:"instruction"`
	ReplyLang   string `json:"replyLang,omitempty"`
	Tone        string `json:"tone,omitempty"`
	Background  string `json:"-"`
}

type Advisor interface {
	Assist(ctx context.Context, in AssistInput) (string, error)
	// AssistStream 同 Assist，但每產生一段文字就呼叫 onChunk（依序、同一 goroutine），回傳完整結果。
	AssistStream(ctx context.Context, in AssistInput, onChunk func(string)) (string, error)
}
