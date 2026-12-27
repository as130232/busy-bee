package meeting

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	dm "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	mc "github.com/as130232/busy-bee/busy-bee-be/domain/meetingcontext"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"
)

type SummaryTx interface {
	LockSummary(context.Context, uuid.UUID, uuid.UUID) (time.Time, error)
	ReplaceSummary(context.Context, uuid.UUID, uuid.UUID, time.Time, dm.SummaryDocument) (dm.Meeting, error)
}

type SummaryUC struct {
	Repo interface {
		GetForUser(context.Context, uuid.UUID, uuid.UUID) (dm.Meeting, error)
		SummaryHistory(context.Context, uuid.UUID, uuid.UUID) ([]dm.SummaryVersion, error)
	}
	Contexts interface {
		List(context.Context, uuid.UUID, uuid.UUID) ([]mc.Context, error)
	}
	AI     dm.SummaryRewriter
	WithTx func(context.Context, func(SummaryTx) error) error
}

type SummaryPrompt struct {
	Revision     time.Time `json:"revision"`
	Instruction  string    `json:"instruction"`
	SectionIndex *int      `json:"sectionIndex"`
	PointIndex   *int      `json:"pointIndex"`
}

func (uc SummaryUC) completed(ctx context.Context, id, uid uuid.UUID) (dm.Meeting, error) {
	m, err := uc.Repo.GetForUser(ctx, id, uid)
	if errors.Is(err, dm.ErrNotFound) {
		return dm.Meeting{}, apperr.New(errcode.NotFound)
	}
	if err != nil {
		return dm.Meeting{}, apperr.Wrap(err, errcode.Internal)
	}
	if m.Status != dm.StatusCompleted {
		return dm.Meeting{}, apperr.New(errcode.Conflict)
	}
	return m, nil
}

func (uc SummaryUC) History(ctx context.Context, id, uid uuid.UUID) ([]dm.SummaryVersion, error) {
	m, err := uc.completed(ctx, id, uid)
	if err != nil {
		return nil, err
	}
	versions, err := uc.Repo.SummaryHistory(ctx, id, uid)
	if err != nil {
		return nil, apperr.Wrap(err, errcode.Internal)
	}
	for i := range versions {
		versions[i].Document.Normalize(m.TranscriptSegments)
	}
	return versions, nil
}

func (uc SummaryUC) Save(ctx context.Context, id, uid uuid.UUID, rev time.Time, doc dm.SummaryDocument) (dm.Meeting, error) {
	if rev.IsZero() || doc.Sections == nil || doc.Pins == nil || !doc.Valid() {
		return dm.Meeting{}, apperr.New(errcode.Param, "document")
	}
	m, err := uc.completed(ctx, id, uid)
	if err != nil {
		return dm.Meeting{}, err
	}
	if !rev.Equal(m.UpdatedAt) {
		return dm.Meeting{}, apperr.New(errcode.Conflict)
	}
	doc.Normalize(m.TranscriptSegments)
	var saved dm.Meeting
	err = uc.WithTx(ctx, func(tx SummaryTx) error {
		current, err := tx.LockSummary(ctx, id, uid)
		if err != nil {
			return err
		}
		if !current.Equal(rev) {
			return dm.ErrStatusConflict
		}
		saved, err = tx.ReplaceSummary(ctx, id, uid, rev, doc)
		return err
	})
	if errors.Is(err, dm.ErrStatusConflict) {
		return dm.Meeting{}, apperr.New(errcode.Conflict)
	}
	if err != nil {
		return dm.Meeting{}, apperr.Wrap(err, errcode.Internal)
	}
	return saved, nil
}

// Draft 不持有資料庫鎖，使用者確認時再比對版本。重新整理摘要不經轉寫、行動項或標題處理。
func (uc SummaryUC) Draft(ctx context.Context, id, uid uuid.UUID, in SummaryPrompt) (dm.SummaryDocument, error) {
	var empty dm.SummaryDocument
	in.Instruction = strings.TrimSpace(in.Instruction)
	if in.Revision.IsZero() || utf8.RuneCountInString(in.Instruction) > 2000 || (in.SectionIndex == nil && in.PointIndex != nil) {
		return empty, apperr.New(errcode.Param, "instruction")
	}
	m, err := uc.completed(ctx, id, uid)
	if err != nil {
		return empty, err
	}
	if !in.Revision.Equal(m.UpdatedAt) {
		return empty, apperr.New(errcode.Conflict)
	}
	text := dm.TimestampedTranscript(m.TranscriptSegments, m.Transcript)
	if strings.TrimSpace(text) == "" {
		return empty, apperr.New(errcode.Param, "transcript")
	}
	if utf8.RuneCountInString(text) > 200000 {
		return empty, apperr.New(errcode.RequestTooLarge)
	}
	request := dm.RewriteInput{Scenario: m.Scenario, Transcript: text, Instruction: in.Instruction}
	if in.SectionIndex != nil {
		i := *in.SectionIndex
		if i < 0 || i >= len(m.SummarySections) || slices.Contains(m.SummaryPins, m.SummarySections[i].Type) {
			return empty, apperr.New(errcode.Param, "sectionIndex")
		}
		section := m.SummarySections[i]
		request.Section = &section
		if in.PointIndex != nil {
			j := *in.PointIndex
			if j < 0 || j >= len(section.Items) {
				return empty, apperr.New(errcode.Param, "pointIndex")
			}
			request.Point = &section.Items[j]
		}
	}
	if uc.Contexts != nil {
		contexts, e := uc.Contexts.List(ctx, id, uid)
		if e != nil {
			return empty, apperr.Wrap(e, errcode.Internal)
		}
		request.Background = mc.PromptBlock(contexts)
	}
	generated, err := uc.AI.RewriteSummary(ctx, request)
	if err != nil {
		return empty, apperr.Wrap(err, errcode.Internal)
	}
	doc, ok := mergeRewrite(m, in, generated)
	if !ok {
		return empty, apperr.New(errcode.Internal)
	}
	return doc, nil
}

func mergeRewrite(m dm.Meeting, in SummaryPrompt, generated dm.SummaryDocument) (dm.SummaryDocument, bool) {
	if in.SectionIndex == nil {
		if strings.TrimSpace(generated.Summary) == "" || len(generated.Sections) == 0 {
			return dm.SummaryDocument{}, false
		}
		doc := m.PreserveSummary(generated)
		doc.Normalize(m.TranscriptSegments)
		return doc, doc.Valid()
	}
	// 局部重寫只採用指定範圍，其餘內容與保留設定均從已驗證的原稿複製。
	i := *in.SectionIndex
	if len(generated.Sections) != 1 || generated.Sections[0].Type != m.SummarySections[i].Type || len(generated.Sections[0].Items) == 0 {
		return dm.SummaryDocument{}, false
	}
	doc := dm.SummaryDocument{Summary: m.Summary, Sections: slices.Clone(m.SummarySections), Pins: m.SummaryPins}
	for k, s := range doc.Sections {
		doc.Sections[k].Items = slices.Clone(s.Items)
	}
	replacement := generated.Sections[0]
	if in.PointIndex == nil {
		doc.Sections[i] = replacement
	} else {
		if len(replacement.Items) != 1 {
			return dm.SummaryDocument{}, false
		}
		doc.Sections[i].Items[*in.PointIndex] = replacement.Items[0]
	}
	doc.Normalize(m.TranscriptSegments)
	return doc, doc.Valid()
}
