package search

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/as130232/busy-bee/busy-bee-be/pkg/apperr"
	"github.com/as130232/busy-bee/busy-bee-be/pkg/consts/errcode"

	domainmeeting "github.com/as130232/busy-bee/busy-bee-be/domain/meeting"
	domainsearch "github.com/as130232/busy-bee/busy-bee-be/domain/search"
)

const (
	// qaTopK RAG 檢索取回的片段數上界（token 預算：約 400 字 × 8 ≈ 3200 字 context）。
	qaTopK = 8
	// qaMinScore QA 片段相似度下限；比搜尋的 semanticMinScore(0.65) 略放寬以提升召回。
	qaMinScore = 0.6
	// qaCatalogMax 會議清單納入 prompt 的上界（新→舊），控管 token。
	qaCatalogMax = 40
	// qaNoMatchMsg 無任何可用資料時的固定回覆（此路徑不呼叫 LLM，成本護欄）。
	qaNoMatchMsg = "在你的會議紀錄中找不到與這個問題相關的內容。"
)

// meetingCatalog 提供使用者會議目錄（標題/日期/摘要），供 QA 回答列舉、時間型問題。
type meetingCatalog interface {
	ListQACatalog(ctx context.Context, userID uuid.UUID, scope []uuid.UUID, limit int32) ([]domainmeeting.Meeting, error)
	ListQASegments(ctx context.Context, userID uuid.UUID, scope []uuid.UUID) (map[uuid.UUID][]domainmeeting.TranscriptSegment, error)
}

// QAUC 跨會議 RAG 問答：問題向量化 → 檢索 top-K 片段 + 會議清單 → LLM 生成帶引用答案。
// 無任何可用資料時不呼叫 LLM，直接回提示（成本護欄）。單次問答、無狀態。
type QAUC struct {
	embedder  domainsearch.Embedder
	retriever domainsearch.QARetriever
	answerer  domainsearch.Answerer
	catalog   meetingCatalog
}

func NewQAUC(embedder domainsearch.Embedder, retriever domainsearch.QARetriever, answerer domainsearch.Answerer, catalog meetingCatalog) *QAUC {
	return &QAUC{embedder: embedder, retriever: retriever, answerer: answerer, catalog: catalog}
}

type QAInput struct {
	Question   string
	MeetingIDs []uuid.UUID // nil 代表全部，非 nil 的空集合絕不擴大到全部會議。
	History    []string
}

func (in QAInput) includes(id uuid.UUID) bool {
	return in.MeetingIDs == nil || slices.Contains(in.MeetingIDs, id)
}

// Execute 回傳答案與引用來源。內容片段和會議目錄共用相同範圍，兩者皆無時回 NoMatch。
func (uc *QAUC) Execute(ctx context.Context, userID uuid.UUID, in QAInput) (domainsearch.QAResult, error) {
	if in.MeetingIDs != nil && (len(in.MeetingIDs) == 0 || len(in.MeetingIDs) > 100) {
		return domainsearch.QAResult{}, apperr.New(errcode.Param, "meetingIds")
	}
	if len(in.History) > 4 {
		return domainsearch.QAResult{}, apperr.New(errcode.Param, "history")
	}
	for _, turn := range in.History {
		if utf8.RuneCountInString(turn) > 1000 {
			return domainsearch.QAResult{}, apperr.New(errcode.Param, "history")
		}
	}

	// 短追問（「誰負責？」）常缺主詞。檢索只補最近一輪的開頭，避免長答案稀釋本題。
	query := in.Question
	if n := len(in.History); n > 0 {
		prev := []rune(in.History[n-1])
		query += "\n" + string(prev[:min(240, len(prev))])
	}
	vec, err := uc.embedder.Embed(ctx, query)
	if err != nil {
		return domainsearch.QAResult{}, apperr.Wrap(err, errcode.Internal)
	}
	chunks, err := uc.retriever.SearchSimilarForQA(ctx, userID, vec, qaTopK, in.MeetingIDs)
	if err != nil {
		return domainsearch.QAResult{}, apperr.Wrap(err, errcode.Internal)
	}

	// 目錄和時間錨點失敗可分別降級，不影響語意問答。
	var briefs []domainsearch.MeetingBrief
	if mets, cerr := uc.catalog.ListQACatalog(ctx, userID, in.MeetingIDs, qaCatalogMax); cerr != nil {
		slog.WarnContext(ctx, "qa.catalog_degraded", "err", cerr)
	} else {
		briefs = toMeetingBriefs(slices.DeleteFunc(mets, func(m domainmeeting.Meeting) bool { return !in.includes(m.ID) }))
	}

	sources := make([]domainsearch.QASource, 0, len(chunks))
	var hits []uuid.UUID
	for _, ch := range chunks {
		if ch.Score < qaMinScore || !in.includes(ch.MeetingID) {
			continue
		}
		if !slices.Contains(hits, ch.MeetingID) {
			hits = append(hits, ch.MeetingID)
		}
		sources = append(sources, domainsearch.QASource{
			Index:     len(sources) + 1,
			MeetingID: ch.MeetingID,
			Title:     ch.Title,
			Content:   ch.Content,
		})
	}
	if len(sources) == 0 && len(briefs) == 0 {
		return domainsearch.QAResult{Answer: qaNoMatchMsg, NoMatch: true}, nil
	}

	answer, err := uc.answerer.Answer(ctx, in.Question, in.History, sources, briefs)
	if err != nil {
		return domainsearch.QAResult{}, apperr.Wrap(err, errcode.Internal)
	}
	if len(hits) != 0 {
		if segments, err := uc.catalog.ListQASegments(ctx, userID, hits); err != nil {
			slog.WarnContext(ctx, "qa.timestamps_degraded", "err", err)
		} else {
			for i, src := range sources {
				sources[i].StartMs = sourceTime(segments[src.MeetingID], src.Content)
			}
		}
	}
	return domainsearch.QAResult{Answer: answer, Sources: sources}, nil
}

// SplitIntoChunks 會移除句子間空白。用同一講者前綴串起逐字稿，
// 只接受唯一的完整片段命中，無時間軸、重複或舊索引一律退回會議連結。
func sourceTime(segments []domainmeeting.TranscriptSegment, content string) *int {
	compact := func(s string) string {
		return strings.Map(func(r rune) rune {
			if unicode.IsSpace(r) {
				return -1
			}
			return r
		}, s)
	}
	needle := compact(content)
	if len(segments) == 0 || needle == "" {
		return nil
	}
	var text strings.Builder
	ends := make([]int, len(segments))
	for i := range segments {
		text.WriteString(compact(domainmeeting.FlattenSegments(segments[i : i+1])))
		ends[i] = text.Len()
	}
	pos := strings.Index(text.String(), needle)
	if pos < 0 || pos != strings.LastIndex(text.String(), needle) {
		return nil
	}
	for i, end := range ends {
		if pos < end {
			return &segments[i].StartMs
		}
	}
	return nil
}

// toMeetingBriefs 取最近 qaCatalogMax 場會議轉成目錄項；日期以固定 UTC+8 呈現（容器可能缺 tzdata）。
func toMeetingBriefs(ms []domainmeeting.Meeting) []domainsearch.MeetingBrief {
	if len(ms) > qaCatalogMax {
		ms = ms[:qaCatalogMax]
	}
	out := make([]domainsearch.MeetingBrief, 0, len(ms))
	for _, m := range ms {
		out = append(out, domainsearch.MeetingBrief{
			Title:   m.Title,
			Date:    m.CreatedAt.UTC().Add(8 * time.Hour).Format("2006-01-02"),
			Summary: m.Summary,
		})
	}
	return out
}
