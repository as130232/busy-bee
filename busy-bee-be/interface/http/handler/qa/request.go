package qa

import (
	"encoding/json"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

type askRequest struct {
	Question   string          `json:"question"`
	MeetingIDs json.RawMessage `json:"meetingIds"`
	History    []string        `json:"history"`
}

// 只有省略欄位才表示全部會議。明傳 null 或 [] 不能意外放寬範圍。
func (r askRequest) scope() ([]uuid.UUID, error) {
	if r.MeetingIDs == nil {
		return nil, nil
	}
	var values []string
	if err := json.Unmarshal(r.MeetingIDs, &values); err != nil || len(values) == 0 || len(values) > 100 {
		return nil, apperr.New(errcode.Param, "meetingIds")
	}
	ids := make([]uuid.UUID, 0, len(values))
	for _, value := range values {
		id, err := uuid.Parse(value)
		if err != nil || id == uuid.Nil || len(value) != 36 {
			return nil, apperr.New(errcode.Param, "meetingIds")
		}
		ids = append(ids, id)
	}
	return ids, nil
}
