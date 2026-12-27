package meeting

import (
	"context"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const BriefPin = "$summary"

type SummaryDocument struct {
	Summary  string           `json:"summary"`
	Sections []SummarySection `json:"sections"`
	Pins     []string         `json:"pins"`
}

type SummaryVersion struct {
	ArchivedAt time.Time       `json:"archivedAt"`
	Document   SummaryDocument `json:"document"`
}

type RewriteInput struct {
	Scenario    Scenario        `json:"scenario"`
	Transcript  string          `json:"transcript"`
	Background  string          `json:"background"`
	Instruction string          `json:"instruction"`
	Section     *SummarySection `json:"section,omitempty"`
	Point       *SummaryPoint   `json:"point,omitempty"`
}

type SummaryRewriter interface {
	RewriteSummary(context.Context, RewriteInput) (SummaryDocument, error)
}

// 清理舊版資料的空陣列與模型捏造的時間。只有精確對上逐字稿起點才允許跳轉。
func (d *SummaryDocument) Normalize(segments []TranscriptSegment) {
	starts := make(map[int]bool, len(segments))
	for _, s := range segments {
		if s.StartMs >= 0 {
			starts[s.StartMs] = true
		}
	}
	if d.Pins == nil {
		d.Pins = []string{}
	}
	if d.Sections == nil {
		d.Sections = []SummarySection{}
	}
	for i := range d.Sections {
		s := &d.Sections[i]
		if s.Items == nil {
			s.Items = []SummaryPoint{}
		}
		for j := range s.Items {
			p := &s.Items[j]
			if p.StartMs != nil && !starts[*p.StartMs] {
				p.StartMs = nil
			}
		}
	}
}

func (d SummaryDocument) Valid() bool {
	if len(d.Sections) > 40 || utf8.RuneCountInString(d.Summary) > 4000 || strings.ContainsRune(d.Summary, 0) {
		return false
	}
	types := map[string]bool{BriefPin: true}
	count := 0
	for _, s := range d.Sections {
		if types[s.Type] || strings.TrimSpace(s.Type) == "" || len(s.Type) > 128 || strings.TrimSpace(s.Title) == "" || len(s.Title) > 1024 || strings.ContainsRune(s.Type+s.Title, 0) {
			return false
		}
		types[s.Type] = true
		count += len(s.Items)
		for _, p := range s.Items {
			if strings.TrimSpace(p.Text+p.Heading) == "" || len(p.Text) > 24000 || len(p.Heading) > 2048 || len(p.Speaker) > 256 || strings.ContainsRune(p.Text+p.Heading+p.Speaker, 0) {
				return false
			}
		}
	}
	for _, pin := range d.Pins {
		if !types[pin] {
			return false
		}
		delete(types, pin)
	}
	return count <= 500 && (strings.TrimSpace(d.Summary) != "" || count > 0)
}

// PreserveSummary 從原稿套回鎖定區塊。若模型省略區塊，也必須保留。
func (m Meeting) PreserveSummary(generated SummaryDocument) SummaryDocument {
	generated.Pins = []string{}
	if slices.Contains(m.SummaryPins, BriefPin) {
		generated.Summary = m.Summary
		generated.Pins = append(generated.Pins, BriefPin)
	}
	for i, old := range m.SummarySections {
		if !slices.Contains(m.SummaryPins, old.Type) {
			continue
		}
		generated.Pins = append(generated.Pins, old.Type)
		j := slices.IndexFunc(generated.Sections, func(s SummarySection) bool { return s.Type == old.Type })
		if j >= 0 {
			generated.Sections[j] = old
		} else {
			generated.Sections = slices.Insert(generated.Sections, min(i, len(generated.Sections)), old)
		}
	}
	return generated
}
