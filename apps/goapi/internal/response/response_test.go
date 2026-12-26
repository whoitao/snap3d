package response

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"
)

func TestSuccessEnvelopeAtFixedClock(t *testing.T) {
	now := time.Date(2025, 12, 25, 0, 0, 0, 0, time.UTC)
	encoded, err := json.Marshal(OKAt(map[string]any{"status": "ok"}, now))
	if err != nil {
		t.Fatal(err)
	}
	expected := `{"code":0,"message":"success","data":{"status":"ok"},"timestamp":1766620800000}`
	if string(encoded) != expected {
		t.Fatalf("JSON = %s, want %s", encoded, expected)
	}
}

func TestFailureDataShapes(t *testing.T) {
	now := time.UnixMilli(1766620800000)
	failure := FailAt(CodeNotFound, "missing", nil, now)
	if failure.Data != nil {
		t.Fatalf("data = %#v, want nil", failure.Data)
	}

	withFields := FailAt(CodeValidationFailed, "invalid", &FailureData{
		Fields: map[string]string{"name": "required"},
	}, now)
	if withFields.Data == nil || withFields.Data.Fields["name"] != "required" || withFields.Data.Budget != nil {
		t.Fatalf("fields data = %#v", withFields.Data)
	}

	withBudget := FailAt(CodeSceneBudgetExceeded, "budget", &FailureData{
		Fields: map[string]string{},
		Budget: map[string]any{"maxNodes": 1000},
	}, now)
	encoded, err := json.Marshal(withBudget.Data)
	if err != nil {
		t.Fatal(err)
	}
	var data map[string]any
	if err := json.Unmarshal(encoded, &data); err != nil {
		t.Fatal(err)
	}
	if data["fields"] == nil || data["budget"] == nil {
		t.Fatalf("budget data = %v", data)
	}
}

func TestErrorCodesAndHTTPStatus(t *testing.T) {
	expected := map[int]int{
		CodeValidationFailed:    http.StatusBadRequest,
		CodeUnauthorized:        http.StatusUnauthorized,
		CodeForbidden:           http.StatusForbidden,
		CodeNotFound:            http.StatusNotFound,
		CodeInvalidState:        http.StatusConflict,
		CodeRevisionMismatch:    http.StatusConflict,
		CodeSceneShrinkBlocked:  http.StatusConflict,
		CodeUpgradeRequired:     http.StatusConflict,
		CodeShareRevoked:        http.StatusGone,
		CodeSceneTooLarge:       http.StatusRequestEntityTooLarge,
		CodeUnsupportedFormat:   http.StatusUnsupportedMediaType,
		CodeQuotaExceeded:       http.StatusUnprocessableEntity,
		CodeSceneBudgetExceeded: http.StatusUnprocessableEntity,
		CodeRateLimited:         http.StatusTooManyRequests,
		CodeInternalError:       http.StatusInternalServerError,
		CodeExportFailed:        http.StatusInternalServerError,
	}
	if len(AllErrorCodes) != len(expected) {
		t.Fatalf("error code count = %d, want %d", len(AllErrorCodes), len(expected))
	}
	for _, code := range AllErrorCodes {
		if StatusForCode(code) != expected[code] {
			t.Errorf("StatusForCode(%d) = %d, want %d", code, StatusForCode(code), expected[code])
		}
		for _, language := range []string{"zh-CN", "en-US"} {
			if LocalizedError(code, language) == "" {
				t.Errorf("missing %s message for %d", language, code)
			}
		}
	}
}

func TestResolveLocaleMatchesNode(t *testing.T) {
	for input, expected := range map[string]string{
		"":                  LocaleZH,
		"en-US":             LocaleEN,
		"en-US,en;q=0.9":    LocaleEN,
		"EN;q=0.8":          LocaleEN,
		"zh-CN,zh;q=0.9":    LocaleZH,
		"zh-Hans":           LocaleZH,
		"fr-FR,en-US;q=0.8": LocaleZH,
	} {
		if actual := ResolveLocale(input); actual != expected {
			t.Errorf("ResolveLocale(%q) = %q, want %q", input, actual, expected)
		}
	}
	if actual := LocalizedError(CodeNotFound, "en-US"); actual != "The requested resource was not found" {
		t.Fatalf("localized message = %q", actual)
	}
}
