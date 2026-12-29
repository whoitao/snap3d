package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/whoitao/snap3d/apps/goapi/internal/public"
)

const (
	testProjectTypeID = "11111111-1111-4111-8111-111111111111"
	testModelID       = "22222222-2222-4222-8222-222222222222"
	testShareToken    = "abcdefghijklmnop"
)

func publicRouter(store *fakePublicStore) http.Handler {
	return newContractRouter(Options{PublicStore: store, ModelStore: store, AuditStore: store})
}

func responseData(t *testing.T, body map[string]any) map[string]any {
	t.Helper()
	data, ok := body["data"].(map[string]any)
	if !ok {
		t.Fatalf("data = %#v", body["data"])
	}
	return data
}

func TestLanguagesOnlyReturnsEnabled(t *testing.T) {
	store := &fakePublicStore{languages: append(contractLanguages(), public.Language{Code: "fr-FR", IsEnabled: false})}
	rec := request(publicRouter(store), http.MethodGet, "/v1/languages", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body=%s", rec.Code, rec.Body.String())
	}
	data := responseData(t, decodeResponse(t, rec))
	items := data["items"].([]any)
	if len(items) != 2 || data["locale"] != nil {
		t.Fatalf("languages data = %v", data)
	}
}

func TestProjectTypesUsesResolvedLocale(t *testing.T) {
	store := &fakePublicStore{
		languages: contractLanguages(),
		projectTypes: []public.PublicProjectType{{
			ID: testProjectTypeID, Code: "room", Name: "Room", Unit: "m", DisplayUnit: "m",
			GridSize: 0.1, Config: json.RawMessage(`{"assetCategories":[]}`), DefaultScene: json.RawMessage(`{}`),
			Locale: "en-US", Translated: true,
		}},
	}
	rec := request(publicRouter(store), http.MethodGet, "/v1/project-types?locale=en-us&limit=2", nil)
	if rec.Code != http.StatusOK || len(store.localeQueries) != 1 || store.localeQueries[0] != "en-US" {
		t.Fatalf("status/locales = %d/%v, body=%s", rec.Code, store.localeQueries, rec.Body.String())
	}
	data := responseData(t, decodeResponse(t, rec))
	if data["locale"] != "en-US" || len(data["items"].([]any)) != 1 {
		t.Fatalf("data = %v", data)
	}
}

func TestLibraryEndpointsForwardStrictQuery(t *testing.T) {
	for _, testCase := range []struct {
		name string
		path string
		id   string
		seed func(*fakePublicStore)
	}{
		{name: "assets", path: "/v1/library/assets", id: "asset-1", seed: func(f *fakePublicStore) {
			f.assets = []public.PublicAsset{{ID: "asset-1", Geometry: json.RawMessage(`{"kind":"primitive"}`), VariantParams: json.RawMessage(`{}`), Tags: []string{}}}
		}},
		{name: "materials", path: "/v1/library/materials", id: "material-1", seed: func(f *fakePublicStore) {
			f.materials = []public.PublicMaterial{{ID: "material-1", Params: json.RawMessage(`{"baseColor":"#ffffff"}`)}}
		}},
		{name: "environments", path: "/v1/library/environments", id: "environment-1", seed: func(f *fakePublicStore) {
			f.environments = []public.PublicEnvironment{{ID: "environment-1", Config: json.RawMessage(`{"exposure":1}`)}}
		}},
		{name: "lights", path: "/v1/library/lights", id: "light-1", seed: func(f *fakePublicStore) {
			f.lights = []public.PublicLight{{ID: "light-1", Config: json.RawMessage(`{"color":"#ffffff"}`)}}
		}},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			store := &fakePublicStore{languages: contractLanguages()}
			testCase.seed(store)
			path := testCase.path + "?projectTypeId=" + testProjectTypeID + "&category=wall&q=room&locale=en-US&limit=2&supports=primitive,composite"
			rec := request(publicRouter(store), http.MethodGet, path, nil)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, body=%s", rec.Code, rec.Body.String())
			}
			data := responseData(t, decodeResponse(t, rec))
			item := data["items"].([]any)[0].(map[string]any)
			if item["id"] != testCase.id || data["locale"] != "en-US" {
				t.Fatalf("data = %v", data)
			}
			if len(store.libraryQueries) != 1 {
				t.Fatalf("queries = %v", store.libraryQueries)
			}
			query := store.libraryQueries[0]
			if query.ProjectTypeID != testProjectTypeID || query.Category != "wall" || query.Q != "room" || query.Limit != 2 || strings.Join(query.Supports, ",") != "primitive,composite" {
				t.Fatalf("query = %#v", query)
			}
		})
	}
}

func TestTemplatesAndFeatured(t *testing.T) {
	store := &fakePublicStore{
		languages: contractLanguages(),
		templates: []public.PublicSceneTemplate{{ID: "template-1", Scene: json.RawMessage(`{"schemaVersion":2}`)}},
		featured:  []public.PublicFeaturedProject{{ID: "project-1", Slug: "demo", Featured: true}},
	}
	rec := request(publicRouter(store), http.MethodGet, "/v1/templates?code=room&projectTypeId="+testProjectTypeID+"&locale=en-US", nil)
	if rec.Code != http.StatusOK || len(store.templateQueries) != 1 || store.templateQueries[0].Code != "room" {
		t.Fatalf("templates status/query = %d/%v", rec.Code, store.templateQueries)
	}
	rec = request(publicRouter(store), http.MethodGet, "/v1/showcase/featured", nil)
	if rec.Code != http.StatusOK || store.languageCalls != 1 {
		// templates 解析一次语言；featured 本身不读取语言。
		t.Fatalf("featured status/language calls = %d/%d", rec.Code, store.languageCalls)
	}
	data := responseData(t, decodeResponse(t, rec))
	if len(data["items"].([]any)) != 1 || data["locale"] != nil {
		t.Fatalf("featured data = %v", data)
	}
}

func TestShowcaseReadAndNotFound(t *testing.T) {
	store := &fakePublicStore{
		languages: contractLanguages(),
		showcase:  &public.PublicShowcase{ID: "project-1", Slug: "demo-room", Scene: json.RawMessage(`{"materials":{}}`)},
	}
	rec := request(publicRouter(store), http.MethodGet, "/v1/showcase/demo-room?locale=en-US", nil)
	if rec.Code != http.StatusOK || len(store.slugQueries) != 1 || store.slugQueries[0] != "demo-room" {
		t.Fatalf("status/slugs = %d/%v, body=%s", rec.Code, store.slugQueries, rec.Body.String())
	}
	data := responseData(t, decodeResponse(t, rec))
	if data["id"] != "project-1" || data["mode"] != nil {
		t.Fatalf("showcase data = %v", data)
	}

	store.showcase = nil
	rec = request(publicRouter(store), http.MethodGet, "/v1/showcase/demo-room", map[string]string{"Accept-Language": "en-US"})
	if rec.Code != http.StatusNotFound {
		t.Fatalf("missing showcase status = %d", rec.Code)
	}
	rec = request(publicRouter(store), http.MethodGet, "/v1/showcase/Invalid_Slug", nil)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("invalid showcase slug status = %d", rec.Code)
	}
}

func TestSharedShowcaseWritesBestEffortAudit(t *testing.T) {
	store := &fakePublicStore{
		languages: contractLanguages(),
		shareResult: public.ShareLookup{Status: public.ShareStatusOK, Showcase: &public.PublicSharedShowcase{
			PublicShowcase:   public.PublicShowcase{ID: "project-1", Slug: "demo", Scene: json.RawMessage(`{}`)},
			Mode:             "view",
			Visibility:       "unlisted",
			ShareToken:       testShareToken,
			AllowMultiplayer: true,
		}},
	}
	rec := request(publicRouter(store), http.MethodGet, "/v1/showcase/share/"+testShareToken+"?locale=en-US", map[string]string{
		"X-Forwarded-For": "203.0.113.9, 10.0.0.1",
		"User-Agent":      "contract-agent",
	})
	if rec.Code != http.StatusOK || len(store.audits) != 1 {
		t.Fatalf("status/audits = %d/%v, body=%s", rec.Code, store.audits, rec.Body.String())
	}
	audit := store.audits[0]
	if audit.Action != "showcase_share_view" || audit.TargetType != "project" || audit.TargetID != "project-1" || audit.IP != "203.0.113.9" || audit.UserAgent == nil || *audit.UserAgent != "contract-agent" {
		t.Fatalf("audit = %#v", audit)
	}
	data := responseData(t, decodeResponse(t, rec))
	if data["mode"] != "view" || data["visibility"] != "unlisted" || data["shareToken"] != testShareToken {
		t.Fatalf("shared data = %v", data)
	}
	if data["allowMultiplayer"] != true {
		t.Fatalf("allowMultiplayer should be exposed on shared payload, got %v", data["allowMultiplayer"])
	}

	store.auditErr = errors.New("audit unavailable")
	rec = request(publicRouter(store), http.MethodGet, "/v1/showcase/share/"+testShareToken, nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("audit failure changed response: %d %s", rec.Code, rec.Body.String())
	}
}

func TestSharedShowcaseRevokedAndMissing(t *testing.T) {
	for _, testCase := range []struct {
		status string
		want   int
		code   float64
	}{
		{status: public.ShareStatusRevoked, want: http.StatusGone, code: 41000},
		{status: public.ShareStatusMissing, want: http.StatusNotFound, code: 40400},
	} {
		store := &fakePublicStore{languages: contractLanguages(), shareResult: public.ShareLookup{Status: testCase.status}}
		rec := request(publicRouter(store), http.MethodGet, "/v1/showcase/share/"+testShareToken, nil)
		body := decodeResponse(t, rec)
		if rec.Code != testCase.want || body["code"] != testCase.code || len(store.audits) != 0 {
			t.Fatalf("status %s: response=%d %v audits=%v", testCase.status, rec.Code, body, store.audits)
		}
	}
}

func TestModelManifestPriorityAndFallback(t *testing.T) {
	store := &fakePublicStore{assetModel: &public.ModelManifest{ID: testModelID, Scope: "asset", Name: "Asset", CreatedAt: stringPointer("2025-01-01T00:00:00.000Z")}}
	rec := request(publicRouter(store), http.MethodGet, "/v1/library/models/"+testModelID, nil)
	if rec.Code != http.StatusOK || store.assetModelCalls != 1 || store.projectModelCalls != 0 {
		t.Fatalf("asset priority = %d calls=%d/%d", rec.Code, store.assetModelCalls, store.projectModelCalls)
	}
	if responseData(t, decodeResponse(t, rec))["scope"] != "asset" {
		t.Fatalf("asset body = %s", rec.Body.String())
	}

	store.assetModel = nil
	store.projectModel = &public.ModelManifest{ID: testModelID, Scope: "project", ProjectID: stringPointer("project-1")}
	rec = request(publicRouter(store), http.MethodGet, "/v1/library/models/"+testModelID, nil)
	if rec.Code != http.StatusOK || store.projectModelCalls != 1 || responseData(t, decodeResponse(t, rec))["scope"] != "project" {
		t.Fatalf("project fallback = %d %s", rec.Code, rec.Body.String())
	}

	store.projectModel = nil
	rec = request(publicRouter(store), http.MethodGet, "/v1/library/models/"+testModelID, nil)
	if rec.Code != http.StatusNotFound || decodeResponse(t, rec)["message"] != "模型不存在或已被删除" {
		t.Fatalf("missing model = %d %s", rec.Code, rec.Body.String())
	}
}

func TestPublicValidationMatchesZodMessages(t *testing.T) {
	for _, testCase := range []struct{ path, message string }{
		{path: "/v1/library/assets?projectTypeId=bad", message: "Invalid UUID"},
		{path: "/v1/library/assets?category=" + strings.Repeat("x", 41), message: "Too big: expected string to have <=40 characters"},
		{path: "/v1/library/assets?q=" + strings.Repeat("x", 121), message: "Too big: expected string to have <=120 characters"},
		{path: "/v1/library/assets?locale=" + strings.Repeat("x", 16), message: "Too big: expected string to have <=15 characters"},
		{path: "/v1/library/assets?limit=0", message: "Too small: expected number to be >=1"},
		{path: "/v1/library/assets?limit=201", message: "Too big: expected number to be <=200"},
		{path: "/v1/library/assets?limit=1.2", message: "Invalid input: expected int, received number"},
		{path: "/v1/library/assets?limit=abc", message: "Invalid input: expected number, received NaN"},
		{path: "/v1/library/assets?supports=bad", message: `Invalid option: expected one of "primitive"|"procedural"|"composite"`},
		{path: "/v1/library/assets?supports=", message: "Too small: expected array to have >=1 items"},
		{path: "/v1/library/assets?unknown=x", message: `Unrecognized key: "unknown"`},
		{path: "/v1/templates?unknown=x", message: `Unrecognized key: "unknown"`},
	} {
		t.Run(testCase.path, func(t *testing.T) {
			store := &fakePublicStore{languages: contractLanguages()}
			rec := request(publicRouter(store), http.MethodGet, testCase.path, nil)
			body := decodeResponse(t, rec)
			if rec.Code != http.StatusBadRequest || body["code"] != float64(40001) || body["message"] != testCase.message || body["data"] != nil {
				t.Fatalf("response = %d %v", rec.Code, body)
			}
			if store.languageCalls != 0 {
				t.Fatal("invalid query reached locale store")
			}
		})
	}
}

func TestPublicStoreErrorsUseLocalized500(t *testing.T) {
	store := &fakePublicStore{contentErr: errors.New("postgres unavailable")}
	rec := request(publicRouter(store), http.MethodGet, "/v1/languages", map[string]string{"Accept-Language": "en-US"})
	body := decodeResponse(t, rec)
	if rec.Code != http.StatusInternalServerError || body["code"] != float64(50000) || body["message"] != "The service is temporarily unavailable" || body["data"] != nil {
		t.Fatalf("response = %d %v", rec.Code, body)
	}
}

func TestPublicHeadHasNoBody(t *testing.T) {
	store := &fakePublicStore{languages: contractLanguages()}
	rec := request(publicRouter(store), http.MethodHead, "/v1/project-types", nil)
	if rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Fatalf("HEAD response = %d %q", rec.Code, rec.Body.String())
	}
}

func stringPointer(value string) *string { return &value }
