package meeting

import (
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	app "github.com/as130232/busy-bee/busy-bee-be/application/meeting"
	dm "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
	"github.com/as130232/busy-bee/busy-bee-be/interface/http/response"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

func summaryIDs(c *gin.Context) (uuid.UUID, uuid.UUID, bool) {
	uid, ok := user.IDFrom(c.Request.Context())
	if !ok {
		response.Fail(c, apperr.New(errcode.Unauthorized))
		return uuid.Nil, uuid.Nil, false
	}
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		response.Fail(c, apperr.New(errcode.Param, "id"))
		return uuid.Nil, uuid.Nil, false
	}
	return id, uid, true
}

func (h *Handler) DraftSummary(c *gin.Context) {
	id, uid, ok := summaryIDs(c)
	if !ok {
		return
	}
	var in app.SummaryPrompt
	if c.ShouldBindJSON(&in) != nil {
		response.Fail(c, apperr.New(errcode.Param, "body"))
		return
	}
	draft, err := h.uc.Summary.Draft(c.Request.Context(), id, uid, in)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, draft)
}

func (h *Handler) SummaryHistory(c *gin.Context) {
	id, uid, ok := summaryIDs(c)
	if !ok {
		return
	}
	history, err := h.uc.Summary.History(c.Request.Context(), id, uid)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, history)
}

func (h *Handler) SaveSummary(c *gin.Context) {
	id, uid, ok := summaryIDs(c)
	if !ok {
		return
	}
	var in struct {
		Revision time.Time          `json:"revision"`
		Document dm.SummaryDocument `json:"document"`
	}
	if c.ShouldBindJSON(&in) != nil {
		response.Fail(c, apperr.New(errcode.Param, "body"))
		return
	}
	m, err := h.uc.Summary.Save(c.Request.Context(), id, uid, in.Revision, in.Document)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, toMeetingDetailResponse(m))
}
