package meetingcontext

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"
)

type Term struct {
	Word  string `json:"word"`
	Alias string `json:"alias"`
}

type Project struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Background string `json:"background"`
	Terms      []Term `json:"terms"`
}

type Library struct {
	Version   int       `json:"version"`
	Terms     []Term    `json:"terms"`
	Projects  []Project `json:"projects"`
	Retention string    `json:"retention"`
}

var ErrLibraryChanged = errors.New("library has changed")

type LibraryStore interface {
	ReadLibrary(ctx context.Context, owner string) (Library, error)
	SaveLibrary(ctx context.Context, owner string, l Library) (Library, error)
}

func (l Library) Find(id string) (Project, bool) {
	for _, p := range l.Projects {
		if p.ID == id {
			return p, true
		}
	}
	return Project{}, false
}

func validTerms(terms []Term) bool {
	if terms == nil || len(terms) > 80 {
		return false
	}
	seen := map[string]bool{}
	for i, t := range terms {
		t.Word = strings.TrimSpace(t.Word)
		t.Alias = strings.TrimSpace(t.Alias)
		key := strings.ToLower(t.Word)
		if key == "" || seen[key] || utf8.RuneCountInString(t.Word) > 64 || utf8.RuneCountInString(t.Alias) > 64 || strings.ContainsAny(t.Word+t.Alias, "\r\n\x00") {
			return false
		}
		seen[key] = true
		terms[i] = t
	}
	return true
}

func (l *Library) Normalize() bool {
	switch l.Retention {
	case "keep", "week", "month", "text":
	default:
		return false
	}
	if l.Version < 0 || !validTerms(l.Terms) || l.Projects == nil || len(l.Projects) > 30 {
		return false
	}
	seen := map[string]bool{}
	for i, p := range l.Projects {
		p.Name = strings.TrimSpace(p.Name)
		if p.ID == "" || seen[p.ID] || p.Name == "" || utf8.RuneCountInString(p.Name) > 60 || utf8.RuneCountInString(p.Background) > 10000 || !validTerms(p.Terms) {
			return false
		}
		seen[p.ID] = true
		l.Projects[i] = p
	}
	return true
}

// Backgrounds 的詞彙只用來理解原文，不能據此推論本場曾討論過該詞。
func (l Library) Backgrounds(projectID string) []Context {
	var out []Context
	add := func(title string, terms []Term) {
		if len(terms) == 0 {
			return
		}
		c := Context{Title: title}
		var b strings.Builder
		for _, t := range terms {
			c.Keyterms = append(c.Keyterms, t.Word)
			b.WriteString(t.Word)
			if t.Alias != "" {
				b.WriteString("（可能誤辨成 " + t.Alias + "）")
			}
			b.WriteByte('\n')
		}
		c.Content = b.String()
		out = append(out, c)
	}
	if p, ok := l.Find(projectID); ok {
		add("專案詞彙", p.Terms)
		if strings.TrimSpace(p.Background) != "" {
			out = append(out, Context{Title: p.Name, Content: p.Background})
		}
	}
	add("個人詞彙", l.Terms)
	return out
}
