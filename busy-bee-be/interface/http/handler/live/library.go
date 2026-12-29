package live

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"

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

// AssistStream POST /api/v1/meetings/:id/assist/stream — 建議類模式邊產生邊以 SSE 回傳。
// 第一段文字送出前的錯誤照一般 JSON 錯誤回應；之後的錯誤以 `event: error` 通知（不帶原始 cause）。
// 這是唯一不走 response.OK 的成功回應（SSE 無法包成單一 JSON）。
func (h *Handler) AssistStream(c *gin.Context) {
	uid, id, ok := ids(c)
	if !ok {
		return
	}
	var in live.AssistInput
	if c.ShouldBindJSON(&in) != nil {
		response.Fail(c, apperr.New(errcode.Param, "body"))
		return
	}
	started := false
	err := h.live.AssistStream(c.Request.Context(), uid, id, in, func(chunk string) {
		if !started {
			started = true
			hdr := c.Writer.Header()
			hdr.Set("Content-Type", "text/event-stream")
			hdr.Set("Cache-Control", "no-cache")
			hdr.Set("X-Accel-Buffering", "no")
			c.Status(http.StatusOK)
		}
		b, _ := json.Marshal(gin.H{"t": chunk})
		_, _ = fmt.Fprintf(c.Writer, "data: %s\n\n", b)
		c.Writer.Flush()
	})
	if !started {
		if err != nil {
			response.Fail(c, err)
			return
		}
		response.Fail(c, apperr.New(errcode.Internal))
		return
	}
	if err != nil {
		slog.WarnContext(c.Request.Context(), "live.assist_stream_failed", "meeting_id", id.String(), "err", err)
		_, _ = fmt.Fprint(c.Writer, "event: error\ndata: {}\n\n")
	} else {
		_, _ = fmt.Fprint(c.Writer, "event: done\ndata: {}\n\n")
	}
	c.Writer.Flush()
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
