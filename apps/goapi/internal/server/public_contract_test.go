package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/public"
)

func TestNodePublicGolden(t *testing.T) {
	data, err := os.ReadFile("../../../api/testdata/contract/node-baseline.json")
	if err != nil {
		t.Fatalf("read Node fixture: %v", err)
	}
	var fixture fixtureFile
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatalf("decode Node fixture: %v", err)
	}
	now, err := time.Parse(time.RFC3339Nano, fixture.Clock)
	if err != nil {
		t.Fatal(err)
	}

	count := 0
	for _, testCase := range fixture.Cases {
		if testCase.Scenario != "public-locale" && !strings.HasPrefix(testCase.Scenario, "share-") {
			continue
		}
		count++
		t.Run(testCase.Name, func(t *testing.T) {
			store := &fakePublicStore{languages: contractLanguages(), shareStatuses: map[string]string{}}
			switch testCase.Scenario {
			case "share-revoked":
				store.shareStatuses["abcdefgh_1234567"] = public.ShareStatusRevoked
			case "share-missing":
				store.shareStatuses["abcdefgh_1234567"] = public.ShareStatusMissing
			case "share-ok":
				store.shareStatuses["abcdefgh_1234567"] = public.ShareStatusOK
			}
			router := NewRouter(Options{
				Version:     "0.1.0",
				StartedAt:   now.Add(-5 * time.Second),
				Now:         func() time.Time { return now },
				PublicStore: store,
				ModelStore:  store,
				AuditStore:  store,
			})
			req := httptest.NewRequest(testCase.Method, testCase.Path, nil)
			for name, value := range testCase.Headers {
				req.Header.Set(name, value)
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			if rec.Code != testCase.Expected.Status {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, testCase.Expected.Status, rec.Body.String())
			}
			var actualBody any
			if err := json.Unmarshal(rec.Body.Bytes(), &actualBody); err != nil {
				t.Fatalf("decode response %q: %v", rec.Body.String(), err)
			}
			if !reflect.DeepEqual(actualBody, testCase.Expected.Body) {
				actualJSON, _ := json.Marshal(actualBody)
				expectedJSON, _ := json.Marshal(testCase.Expected.Body)
				t.Fatalf("body mismatch\nactual:   %s\nexpected: %s", actualJSON, expectedJSON)
			}
			for name, expected := range testCase.Expected.Headers {
				if actual := rec.Header().Get(name); actual != expected {
					t.Errorf("header %s = %q, want %q", name, actual, expected)
				}
			}
			for _, name := range testCase.Expected.AbsentHeaders {
				if actual := rec.Header().Get(name); actual != "" {
					t.Errorf("header %s = %q, want absent", name, actual)
				}
			}

			if testCase.Scenario == "public-locale" {
				expectedBody := testCase.Expected.Body.(map[string]any)
				expectedData := expectedBody["data"].(map[string]any)
				expectedLocale := expectedData["locale"].(string)
				if store.languageCalls != 1 || len(store.localeQueries) != 1 || store.localeQueries[0] != expectedLocale {
					t.Fatalf("locale calls: languages=%d locales=%v, want %s", store.languageCalls, store.localeQueries, expectedLocale)
				}
			} else {
				if store.languageCalls != 0 || len(store.shareQueries) != 0 || len(store.audits) != 0 {
					t.Fatalf("share preflight caused full read: languages=%d shares=%v audits=%v", store.languageCalls, store.shareQueries, store.audits)
				}
			}
		})
	}
	if count != 5 {
		t.Fatalf("public golden cases = %d, want 5", count)
	}
}

func TestPublicRoutesRemainGetOnly(t *testing.T) {
	store := &fakePublicStore{}
	router := newContractRouter(Options{PublicStore: store, ModelStore: store, AuditStore: store})
	rec := request(router, http.MethodPost, "/v1/languages", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("POST /v1/languages status = %d, want 404", rec.Code)
	}
}
