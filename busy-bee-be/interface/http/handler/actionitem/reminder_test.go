package actionitem

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	appitem "github.com/as130232/busy-bee/busy-bee-be/application/actionitem"
	"github.com/as130232/busy-bee/busy-bee-be/domain/actionitem"
	"github.com/as130232/busy-bee/busy-bee-be/domain/user"
)

type fakeReminderEditor struct{}

func (fakeReminderEditor) UpdateReminder(_ context.Context, id, userID uuid.UUID, s actionitem.ReminderSettings) (actionitem.ActionItem, error) {
	return actionitem.ActionItem{ID: id, UserID: userID, DueAt: &s.DueAt, RemindBeforeMin: s.BeforeMin}, nil
}

func TestUpdateReminder(t *testing.T) {
	gin.SetMode(gin.TestMode)
	e := gin.New()
	h := NewHandler(HandlerUCs{Reminder: appitem.NewReminderUC(fakeReminderEditor{})})
	e.PATCH("/actions/:id", h.Update)
	for _, test := range []struct {
		body string
		want int
	}{
		{`{"dueAt":"2099-01-01T09:00:00+08:00","remindBeforeMin":0}`, http.StatusOK},
		{`{"dueAt":"2099-01-01T09:00:00+08:00","remindBeforeMin":60}`, http.StatusOK},
		{`{"dueAt":"2099-01-01T09:00:00+08:00"}`, http.StatusBadRequest},
		{`{"remindBeforeMin":0}`, http.StatusBadRequest},
		{`{"dueAt":"2099-01-01T09:00:00+08:00","remindBeforeMin":15}`, http.StatusBadRequest},
		{`{"done":true,"dueAt":"2099-01-01T09:00:00+08:00","remindBeforeMin":0}`, http.StatusBadRequest},
	} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPatch, "/actions/"+uuid.NewString(), strings.NewReader(test.body))
		e.ServeHTTP(w, req.WithContext(user.WithID(req.Context(), uuid.New())))
		if w.Code != test.want || test.want == http.StatusOK && !strings.Contains(w.Body.String(), `"remindBeforeMin":`) {
			t.Errorf("%s：收到 %d %s", test.body, w.Code, w.Body.String())
		}
	}
}
