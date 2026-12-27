package live

import (
	"github.com/as130232/busy-bee/busy-bee-be/domain/live"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/interface/http/response"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
	"github.com/gin-gonic/gin"
)

func (h *Handler) Assist(c *gin.Context) {
	uid, id, ok := ids(c)
	if !ok {
		return
	}
	var in live.AssistInput
	if c.ShouldBindJSON(&in) != nil {
		response.Fail(c, apperr.New(errcode.Param, "body"))
		return
	}
	text, err := h.live.Assist(c.Request.Context(), uid, id, in)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, gin.H{"text": text})
}

func (h *Handler) ReadLibrary(c *gin.Context) {
	uid, ok := userFrom(c)
	if !ok {
		return
	}
	l, err := h.library.Read(c.Request.Context(), uid)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, l)
}
func (h *Handler) SaveLibrary(c *gin.Context) {
	uid, ok := userFrom(c)
	if !ok {
		return
	}
	var in mc.Library
	if c.ShouldBindJSON(&in) != nil {
		response.Fail(c, apperr.New(errcode.Param, "body"))
		return
	}
	l, err := h.library.Save(c.Request.Context(), uid, in)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, l)
}
func (h *Handler) Assign(c *gin.Context) {
	uid, id, ok := ids(c)
	if !ok {
		return
	}
	var in struct {
		ProjectID *string `json:"projectId"`
	}
	if c.ShouldBindJSON(&in) != nil || in.ProjectID == nil {
		response.Fail(c, apperr.New(errcode.Param, "projectId"))
		return
	}
	if err := h.library.Assign(c.Request.Context(), uid, id, *in.ProjectID); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, gin.H{})
}
func (h *Handler) RemoveAudio(c *gin.Context) {
	uid, id, ok := ids(c)
	if !ok {
		return
	}
	if err := h.library.RemoveAudio(c.Request.Context(), uid, id); err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, gin.H{})
}

func (h *Handler) History(c *gin.Context) {
	uid, ok := userFrom(c)
	if !ok {
		return
	}
	result, err := h.library.History(c.Request.Context(), uid, c.Param("projectId"))
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, result)
}
