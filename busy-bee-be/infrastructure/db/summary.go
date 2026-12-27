package db

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	"github.com/as130232/busy-bee/busy-bee-be/infrastructure/db/sqlcgen"
)

func (r *MeetingRepo) SummaryHistory(ctx context.Context, id, uid uuid.UUID) ([]meeting.SummaryVersion, error) {
	rows, err := r.q.ListSummaryVersions(ctx, sqlcgen.ListSummaryVersionsParams{MeetingID: id, UserID: uid})
	if err != nil {
		return nil, err
	}
	versions := make([]meeting.SummaryVersion, 0, len(rows))
	for _, row := range rows {
		doc := meeting.SummaryDocument{Summary: row.Summary, Pins: row.Pins}
		if err := json.Unmarshal(row.Sections, &doc.Sections); err != nil {
			return nil, err
		}
		versions = append(versions, meeting.SummaryVersion{ArchivedAt: row.ArchivedAt, Document: doc})
	}
	return versions, nil
}

func (r *MeetingRepo) LockSummary(ctx context.Context, id, uid uuid.UUID) (time.Time, error) {
	revision, err := r.q.LockSummary(ctx, sqlcgen.LockSummaryParams{ID: id, UserID: uid})
	if err != nil {
		return time.Time{}, mapNoRows(err, meeting.ErrStatusConflict, "db.LockSummary")
	}
	return revision, nil
}

func (r *MeetingRepo) ReplaceSummary(ctx context.Context, id, uid uuid.UUID, revision time.Time, doc meeting.SummaryDocument) (meeting.Meeting, error) {
	sections, err := json.Marshal(doc.Sections)
	if err != nil {
		return meeting.Meeting{}, err
	}
	row, err := r.q.ReplaceSummary(ctx, sqlcgen.ReplaceSummaryParams{ID: id, UserID: uid, Revision: revision, Summary: doc.Summary, Sections: sections, Pins: doc.Pins})
	if err != nil {
		return meeting.Meeting{}, mapNoRows(err, meeting.ErrStatusConflict, "db.ReplaceSummary")
	}
	return toDomainMeeting(ctx, row), nil
}
