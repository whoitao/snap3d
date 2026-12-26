package public

import (
	"net/url"
	"strings"
	"testing"
)

func TestParseLibraryQueryDefaultsAndTransforms(t *testing.T) {
	query, message := ParseLibraryQuery(url.Values{
		"category": {"  wall  "},
		"q":        {"  room  "},
		"locale":   {" en-US "},
		"limit":    {"1e2"},
		"supports": {" primitive, ,composite "},
	})
	if message != "" {
		t.Fatal(message)
	}
	if query.Limit != 100 || query.Category != "wall" || query.Q != "room" || query.Locale != "en-US" || strings.Join(query.Supports, ",") != "primitive,composite" {
		t.Fatalf("query = %#v", query)
	}
}

func TestParseLimitMatchesZodCoercion(t *testing.T) {
	for _, testCase := range []struct {
		raw     string
		value   int
		message string
	}{
		{raw: "", message: "Too small: expected number to be >=1"},
		{raw: "0", message: "Too small: expected number to be >=1"},
		{raw: "201", message: "Too big: expected number to be <=200"},
		{raw: "1.2", message: "Invalid input: expected int, received number"},
		{raw: "abc", message: "Invalid input: expected number, received NaN"},
		{raw: "1", value: 1},
		{raw: "200", value: 200},
	} {
		value, message := parseLimit(testCase.raw)
		if value != testCase.value || message != testCase.message {
			t.Errorf("parseLimit(%q) = %d/%q, want %d/%q", testCase.raw, value, message, testCase.value, testCase.message)
		}
	}
}

func TestParseLibraryQueryOffset(t *testing.T) {
	query, message := ParseLibraryQuery(url.Values{"offset": {"120"}})
	if message != "" || query.Offset != 120 {
		t.Fatalf("offset = %d, message = %q", query.Offset, message)
	}
	if _, message := ParseLibraryQuery(url.Values{"offset": {"-1"}}); message != "Too small: expected number to be >=0" {
		t.Fatalf("negative offset message = %q", message)
	}
	if _, message := ParseLibraryQuery(url.Values{"offset": {"1.5"}}); message != "Invalid input: expected int, received number" {
		t.Fatalf("float offset message = %q", message)
	}
}

func TestQueryValidationReturnsFieldErrorBeforeUnknownKey(t *testing.T) {
	_, message := ParseLibraryQuery(url.Values{"unknown": {"x"}, "limit": {"0"}})
	if message != "Too small: expected number to be >=1" {
		t.Fatalf("message = %q", message)
	}
	_, message = ParseLibraryQuery(url.Values{"unknown": {"x"}, "projectTypeId": {"bad"}})
	if message != "Invalid UUID" {
		t.Fatalf("message = %q", message)
	}
}

func TestQueryValidationUsesUTF16Length(t *testing.T) {
	// JavaScript 与 Zod 使用 UTF-16 code unit 计算长度。
	value := strings.Repeat("😀", 21)
	_, message := ParseSceneTemplateQuery(url.Values{"code": {value}})
	if message != "Too big: expected string to have <=40 characters" {
		t.Fatalf("message = %q", message)
	}
}
