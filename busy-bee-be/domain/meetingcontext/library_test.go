package meetingcontext

import (
	"strings"
	"testing"
)

func validLibrary() Library {
	return Library{Retention: "keep", Terms: []Term{{Word: " API "}}, Projects: []Project{
		{ID: "one", Name: " One ", Terms: []Term{{Word: "DVA", Alias: "DBA"}}, Background: "規格"},
		{ID: "two", Name: "Two", Terms: []Term{{Word: "other"}}},
	}}
}
func TestLibraryScope(t *testing.T) {
	l := validLibrary()
	if !l.Normalize() {
		t.Fatal("valid library rejected")
	}
	cs := l.Backgrounds("one")
	block := PromptBlock(cs)
	words := MergeKeyterms(nil, cs, 100)
	if len(words) != 2 || words[0] != "DVA" || words[1] != "API" || !strings.Contains(block, "DBA") || strings.Contains(block, "other") {
		t.Fatal("wrong terms or scope")
	}
	if c := l.Backgrounds(""); len(c) != 1 || c[0].Keyterms[0] != "API" {
		t.Fatal("unassigned scope")
	}
}
func TestInvalidLibrary(t *testing.T) {
	for _, change := range []func(*Library){
		func(l *Library) { l.Projects[0].ID = "two" },
		func(l *Library) { l.Retention = "delete_all" },
		func(l *Library) { l.Terms = append(l.Terms, Term{Word: "api"}) },
		func(l *Library) { l.Terms[0].Word = "a\nb" },
		func(l *Library) { l.Projects[1].Background = strings.Repeat("字", 10001) },
		func(l *Library) { l.Projects[0].Terms = nil },
	} {
		l := validLibrary()
		change(&l)
		if l.Normalize() {
			t.Fatal("accepted invalid library")
		}
	}
}

func TestSummaryTemplatesValidationAndIsolation(t *testing.T) {
	l := validLibrary()
	l.Templates = []SummaryTemplate{{Name: " Plan ", Instruction: " 不得當成背景 "}}
	if !l.Normalize() || l.Templates[0].Name != "Plan" || strings.Contains(PromptBlock(l.Backgrounds("one")), "不得當成背景") {
		t.Fatal(l)
	}
	for _, extra := range []SummaryTemplate{{Name: "PLAN", Instruction: "重複"}, {Name: "太長", Instruction: strings.Repeat("字", 2001)}, {Name: "空白", Instruction: " "}} {
		l.Templates = append(l.Templates[:1], extra)
		if l.Normalize() {
			t.Fatal("invalid template accepted")
		}
	}
}
