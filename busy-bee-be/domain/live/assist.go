package live

import "context"

type AssistInput struct {
	Mode        string `json:"mode"`
	Text        string `json:"text"`
	Instruction string `json:"instruction"`
	Background  string `json:"-"`
}
type Advisor interface {
	Assist(ctx context.Context, in AssistInput) (string, error)
}
