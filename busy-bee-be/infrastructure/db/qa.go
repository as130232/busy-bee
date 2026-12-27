package db

import (
	"context"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

// ListQACatalog 先限定本人與指定會議，再截取近期目錄。只讀取提示詞實際使用的欄位。
func (r *MeetingRepo) ListQACatalog(ctx context.Context, userID uuid.UUID, scope []uuid.UUID, limit int32) ([]meeting.Meeting, error) {
	rows, err := r.q.ListQACatalog(ctx, sqlcgen.ListQACatalogParams{UserID: userID, Scope: scope, MaxRows: limit})
	if err != nil {
		return nil, apperr.Wrap(err, errcode.Internal)
	}
	out := make([]meeting.Meeting, 0, len(rows))
	for _, row := range rows {
		out = append(out, meeting.Meeting{ID: row.ID, Title: row.Title, Summary: row.Summary, CreatedAt: row.CreatedAt})
	}
	return out, nil
}

// ListQASegments 僅對命中的會議批次讀取逐字稿片段，不送進 LLM。
func (r *MeetingRepo) ListQASegments(ctx context.Context, userID uuid.UUID, scope []uuid.UUID) (map[uuid.UUID][]meeting.TranscriptSegment, error) {
	rows, err := r.q.ListQASegments(ctx, sqlcgen.ListQASegmentsParams{UserID: userID, Scope: scope})
	if err != nil {
		return nil, apperr.Wrap(err, errcode.Internal)
	}
	out := make(map[uuid.UUID][]meeting.TranscriptSegment, len(rows))
	for _, row := range rows {
		var segments []meeting.TranscriptSegment
		unmarshalJSONB(ctx, row.ID, "transcriptSegments", row.TranscriptSegments, &segments)
		out[row.ID] = segments
	}
	return out, nil
}
