package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/public"
)

type fixtureFile struct {
	Version       int           `json:"version"`
	Clock         string        `json:"clock"`
	SessionSecret string        `json:"sessionSecret"`
	Cases         []fixtureCase `json:"cases"`
}

type fixtureCase struct {
	Name     string            `json:"name"`
	Scenario string            `json:"scenario"`
	Method   string            `json:"method"`
	Path     string            `json:"path"`
	Headers  map[string]string `json:"headers"`
	Body     any               `json:"body"`
	Expected struct {
		Status        int               `json:"status"`
		Headers       map[string]string `json:"headers"`
		AbsentHeaders []string          `json:"absentHeaders"`
		Body          any               `json:"body"`
	} `json:"expected"`
}

// TestNodeFoundationGolden 直接重放 P0 的同一份 Node 基线，避免维护两份预期。
func TestNodeFoundationGolden(t *testing.T) {
	data, err := os.ReadFile("../../testdata/contract/node-baseline.json")
	if err != nil {
		t.Fatalf("read Node fixture: %v", err)
	}
	var fixture fixtureFile
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatalf("decode Node fixture: %v", err)
	}
	if fixture.Version != 1 {
		t.Fatalf("fixture version = %d, want 1", fixture.Version)
	}
	now, err := time.Parse(time.RFC3339Nano, fixture.Clock)
	if err != nil {
		t.Fatalf("parse fixture clock: %v", err)
	}

	count := 0
	for _, testCase := range fixture.Cases {
		if testCase.Scenario != "foundation" {
			continue
		}
		count++
		t.Run(testCase.Name, func(t *testing.T) {
			router := NewRouter(Options{
				Version:   "0.1.0",
				StartedAt: now.Add(-5 * time.Second),
				Now:       func() time.Time { return now },
			})
			var requestBody bytes.Reader
			if testCase.Body != nil {
				encoded, err := json.Marshal(testCase.Body)
				if err != nil {
					t.Fatalf("encode request body: %v", err)
				}
				requestBody = *bytes.NewReader(encoded)
			}
			req := httptest.NewRequest(testCase.Method, testCase.Path, &requestBody)
			for name, value := range testCase.Headers {
				req.Header.Set(name, value)
			}
			if testCase.Body != nil {
				req.Header.Set("Content-Type", "application/json")
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			if rec.Code != testCase.Expected.Status {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, testCase.Expected.Status, rec.Body.String())
			}
			var actualBody any
			if err := json.Unmarshal(rec.Body.Bytes(), &actualBody); err != nil {
				t.Fatalf("decode response body %q: %v", rec.Body.String(), err)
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
		})
	}
	if count == 0 {
		t.Fatal("Node fixture contains no foundation cases")
	}
}

// P5 后冻结全部已迁移路由，防止遗漏或提前引入计划外接口。
func TestRegisteredRoutesMatchP1ToP5Scope(t *testing.T) {
	readOnly := []string{
		"/health", "/healthz", "/readyz", "/v1/meta",
		"/v1/languages", "/v1/project-types", "/v1/meta/bootstrap",
		"/v1/library/assets", "/v1/library/materials",
		"/v1/library/environments", "/v1/library/lights", "/v1/library/catalog",
		"/v1/library/models/:id", "/v1/templates",
		"/v1/showcase/featured", "/v1/showcase/:slug",
		"/v1/showcase/share/:token/status", "/v1/showcase/share/:token",
	}
	writes := map[string][]string{
		http.MethodPost: {
			"/v1/auth/register", "/v1/auth/login", "/v1/auth/logout", "/v1/auth/password",
			"/v1/admin/users", "/v1/admin/languages", "/v1/admin/languages/:code/default",
			"/v1/api-keys", "/v1/api-keys/",
			"/v1/admin/project-types", "/v1/admin/library/assets", "/v1/admin/library/assets/import-manifests",
			"/v1/admin/library/materials", "/v1/admin/library/environments", "/v1/admin/library/lights",
			"/v1/admin/uploads/thumbnail", "/v1/admin/uploads/texture", "/v1/admin/thumbnail-jobs",
			"/v1/projects", "/v1/projects/:id/copy", "/v1/projects/:id/thumbnail", "/v1/projects/:id/publish",
			"/v1/projects/:id/unpublish", "/v1/projects/:id/shares", "/v1/projects/:id/versions/:versionId/restore",
			"/v1/showcase/share/:token/room-token",
			"/v1/uploads/texture", "/v1/uploads/avatar", "/v1/uploads/model", "/v1/library/assets",
			"/v1/admin/scene-templates", "/v1/admin/asset-models", "/v1/admin/projects/:id/unpublish",
		},
		http.MethodGet: {
			"/v1/auth/session", "/v1/admin/users", "/v1/admin/roles", "/v1/admin/audit-logs",
			"/v1/admin/languages", "/v1/api-keys", "/v1/api-keys/",
			"/v1/admin/project-types", "/v1/admin/library/assets", "/v1/admin/library/materials",
			"/v1/admin/library/environments", "/v1/admin/library/lights", "/v1/admin/thumbnail-jobs",
			"/v1/admin/library/coverage",
			"/v1/admin/project-types/:id/translations", "/v1/admin/library/assets/:id/translations",
			"/v1/admin/library/materials/:id/translations", "/v1/admin/library/environments/:id/translations",
			"/v1/admin/library/lights/:id/translations", "/v1/admin/scene-templates/:id/translations",
			"/v1/projects", "/v1/projects/:id", "/v1/projects/:id/meta", "/v1/projects/:id/shares", "/v1/projects/:id/versions",
			"/v1/projects/:id/versions/:versionId", "/v1/library/my-assets", "/v1/admin/scene-templates",
			"/v1/admin/asset-models", "/v1/admin/models", "/v1/admin/projects", "/v1/admin/projects/:id",
			"/v1/admin/stats/showcase", "/v1/site-settings", "/v1/admin/site-settings",
		},
		http.MethodPatch: {
			"/v1/auth/profile", "/v1/admin/users/:id", "/v1/admin/roles/:code", "/v1/admin/languages/:code",
			"/v1/admin/project-types/:id", "/v1/admin/library/assets/:id", "/v1/admin/library/materials/:id",
			"/v1/admin/library/environments/:id", "/v1/admin/library/lights/:id", "/v1/admin/thumbnail-jobs/:id",
			"/v1/projects/:id", "/v1/projects/:id/shares/:shareId", "/v1/admin/scene-templates/:id", "/v1/admin/asset-models/:id", "/v1/admin/projects/:id/featured",
		},
		http.MethodPut: {
			"/v1/admin/users/:id/password", "/v1/admin/site-settings",
			"/v1/admin/project-types/:id/translations", "/v1/admin/project-types/:id/translations/:locale",
			"/v1/admin/library/assets/:id/translations", "/v1/admin/library/assets/:id/translations/:locale",
			"/v1/admin/library/materials/:id/translations", "/v1/admin/library/materials/:id/translations/:locale",
			"/v1/admin/library/environments/:id/translations", "/v1/admin/library/environments/:id/translations/:locale",
			"/v1/admin/library/lights/:id/translations", "/v1/admin/library/lights/:id/translations/:locale",
			"/v1/projects/:id", "/v1/admin/scene-templates/:id/translations", "/v1/admin/scene-templates/:id/translations/:locale",
		},
		http.MethodDelete: {
			"/v1/admin/languages/:code", "/v1/api-keys/:id",
			"/v1/admin/project-types/:id/translations/:locale", "/v1/admin/library/assets/:id/translations/:locale",
			"/v1/admin/library/materials/:id/translations/:locale", "/v1/admin/library/environments/:id/translations/:locale",
			"/v1/admin/library/lights/:id/translations/:locale", "/v1/admin/scene-templates/:id/translations/:locale",
			"/v1/projects/:id", "/v1/projects/:id/shares/:shareId", "/v1/projects/:id/versions/:versionId",
			"/v1/admin/models/:id",
		},
	}

	expected := make(map[string]struct{})
	for _, path := range readOnly {
		expected["GET "+path] = struct{}{}
		expected["HEAD "+path] = struct{}{}
	}
	for method, paths := range writes {
		for _, path := range paths {
			expected[method+" "+path] = struct{}{}
		}
	}

	router := NewRouter(Options{})
	actual := make(map[string]struct{})
	for _, route := range router.Routes() {
		actual[route.Method+" "+route.Path] = struct{}{}
	}
	for key := range expected {
		if _, ok := actual[key]; !ok {
			t.Errorf("缺少路由: %s", key)
		}
	}
	for key := range actual {
		if _, ok := expected[key]; !ok {
			t.Errorf("未预期的路由: %s", key)
		}
	}
	if len(actual) != len(expected) || len(actual) != 146 {
		t.Fatalf("路由数量 = %d, expected = %d, want 146", len(actual), len(expected))
	}
}

// 公开只读接口必须声明 CDN 缓存；动态接口与元信息不缓存。
func TestPublicReadOnlyRoutesSetCacheControl(t *testing.T) {
	store := &fakePublicStore{
		languages: contractLanguages(),
		showcase:  &public.PublicShowcase{ID: "project-1", Slug: "demo"},
		assetModel: &public.ModelManifest{
			ID: testModelID,
		},
	}
	router := publicRouter(store)

	cacheable := map[string]string{
		"/v1/languages":                     "public, s-maxage=1800, stale-while-revalidate=300",
		"/v1/project-types?locale=zh-CN":    "public, s-maxage=1800, stale-while-revalidate=300",
		"/v1/meta/bootstrap?locale=zh-CN":   "public, s-maxage=1800, stale-while-revalidate=300",
		"/v1/library/assets?locale=zh-CN":   "public, s-maxage=60, stale-while-revalidate=300",
		"/v1/library/catalog?locale=zh-CN":  "public, s-maxage=60, stale-while-revalidate=300",
		"/v1/templates?locale=zh-CN":        "public, s-maxage=60, stale-while-revalidate=300",
		"/v1/showcase/featured":             "public, s-maxage=60, stale-while-revalidate=300",
		"/v1/showcase/demo?locale=zh-CN":    "public, s-maxage=60, stale-while-revalidate=300",
		"/v1/library/models/" + testModelID: "public, s-maxage=60, stale-while-revalidate=300",
	}
	for path, want := range cacheable {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Errorf("%s status = %d, body=%s", path, rec.Code, rec.Body.String())
			continue
		}
		if got := rec.Header().Get("Cache-Control"); got != want {
			t.Errorf("%s Cache-Control = %q, want %q", path, got, want)
		}
		if got := rec.Header().Get("Vercel-CDN-Cache-Control"); got != want {
			t.Errorf("%s Vercel-CDN-Cache-Control = %q, want %q", path, got, want)
		}
	}

	// 缺 locale 的兼容响应允许 200，但禁止 CDN 缓存，避免串语言。
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/project-types", nil))
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("Vercel-CDN-Cache-Control") != "no-store" {
		t.Errorf("missing locale status=%d headers=%v", rec.Code, rec.Header())
	}

	// 非 200 不缓存。
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/showcase/Invalid_Slug?locale=zh-CN", nil))
	if rec.Code != http.StatusNotFound || rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("Vercel-CDN-Cache-Control") != "no-store" {
		t.Errorf("missing showcase status=%d headers=%v", rec.Code, rec.Header())
	}

	// 分享状态/内容保持 no-store，撤销需立即生效。
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/showcase/share/"+testShareToken+"/status", nil))
	if rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get("Vercel-CDN-Cache-Control") != "no-store" {
		t.Errorf("share status headers=%v", rec.Header())
	}

	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/meta", nil))
	if got := rec.Header().Get("Cache-Control"); got != "" {
		t.Errorf("/v1/meta Cache-Control = %q, want empty", got)
	}
}
