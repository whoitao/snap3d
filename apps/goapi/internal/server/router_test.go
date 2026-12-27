package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

var contractNow = time.Date(2025, 12, 25, 0, 0, 0, 0, time.UTC)

type stubDatabase struct {
	ping  func(context.Context) error
	calls int
}

func (s *stubDatabase) Ping(ctx context.Context) error {
	s.calls++
	return s.ping(ctx)
}

func newContractRouter(options Options) *gin.Engine {
	options.Version = "0.1.0"
	options.StartedAt = contractNow.Add(-5 * time.Second)
	options.Now = func() time.Time { return contractNow }
	return NewRouter(options)
}

func request(router http.Handler, method, path string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func decodeResponse(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode body %q: %v", rec.Body.String(), err)
	}
	return body
}

func TestReadyzWithoutDatabase(t *testing.T) {
	db := &stubDatabase{ping: func(context.Context) error { return nil }}
	router := newContractRouter(Options{DatabaseConfigured: true, DB: db})
	rec := request(router, http.MethodGet, "/readyz", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	body := decodeResponse(t, rec)
	data := body["data"].(map[string]any)
	if data["database"] != "ok" || db.calls != 1 {
		t.Fatalf("data = %v, calls = %d", data, db.calls)
	}

	withoutDB := newContractRouter(Options{})
	rec = request(withoutDB, http.MethodGet, "/readyz", nil)
	body = decodeResponse(t, rec)
	data = body["data"].(map[string]any)
	if data["database"] != "not_configured" || data["uptimeSeconds"] != float64(5) {
		t.Fatalf("not_configured data = %v", data)
	}
	if rec.Header().Get("X-Content-Type-Options") != "" {
		t.Fatal("readyz must keep the Node security-header registration order")
	}
}

func TestReadyzFailuresReturn503(t *testing.T) {
	for _, testCase := range []struct {
		name    string
		options Options
	}{
		{
			name: "configured but pool unavailable",
			options: Options{
				DatabaseConfigured: true,
			},
		},
		{
			name: "query failed",
			options: Options{
				DatabaseConfigured: true,
				DB: &stubDatabase{ping: func(context.Context) error {
					return errors.New("database unavailable")
				}},
			},
		},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			router := newContractRouter(testCase.options)
			rec := request(router, http.MethodGet, "/readyz", map[string]string{
				"Accept-Language": "en-US",
			})
			if rec.Code != http.StatusServiceUnavailable {
				t.Fatalf("status = %d, want 503", rec.Code)
			}
			body := decodeResponse(t, rec)
			if body["code"] != float64(50000) || body["data"] != nil ||
				body["message"] != "The service is temporarily unavailable" {
				t.Fatalf("body = %v", body)
			}
		})
	}
}

func TestReadyzPingHasTimeout(t *testing.T) {
	db := &stubDatabase{ping: func(ctx context.Context) error {
		<-ctx.Done()
		return ctx.Err()
	}}
	router := newContractRouter(Options{
		DatabaseConfigured: true,
		DB:                 db,
		ReadyTimeout:       10 * time.Millisecond,
	})
	rec := request(router, http.MethodGet, "/readyz", nil)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", rec.Code)
	}
}

func TestRequestIDPropagationAndGeneration(t *testing.T) {
	router := newContractRouter(Options{})
	valid := "trace.Test_123-abc"
	rec := request(router, http.MethodGet, "/healthz", map[string]string{"X-Request-Id": valid})
	if rec.Header().Get("X-Request-Id") != valid {
		t.Fatalf("request id = %q, want %q", rec.Header().Get("X-Request-Id"), valid)
	}

	uuidPattern := regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)
	generated := make(map[string]struct{})
	for _, invalid := range []string{"", "contains space", strings.Repeat("a", 65), "bad/value", "中文"} {
		rec = request(router, http.MethodGet, "/healthz", map[string]string{"X-Request-Id": invalid})
		actual := rec.Header().Get("X-Request-Id")
		if !uuidPattern.MatchString(actual) {
			t.Fatalf("incoming %q generated request id %q", invalid, actual)
		}
		generated[actual] = struct{}{}
	}
	if len(generated) != 5 {
		t.Fatalf("generated request IDs are not unique: %v", generated)
	}
}

func TestCORSAndSecurityHeaders(t *testing.T) {
	router := newContractRouter(Options{
		AdminOrigin: "https://admin.example.com",
		WebOrigin:   "https://web.example.com",
	})

	rec := request(router, http.MethodOptions, "/v1/unknown", map[string]string{
		"Origin":                        "https://web.example.com",
		"Access-Control-Request-Method": "POST",
	})
	if rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
		t.Fatalf("preflight status/body = %d/%q", rec.Code, rec.Body.String())
	}
	expectedHeaders := map[string]string{
		"Access-Control-Allow-Origin":      "https://web.example.com",
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Methods":     "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Headers":     "Content-Type,Content-Encoding,X-CSRF-Token,X-Request-Id,X-Snap3D-Capabilities,Authorization,If-Match",
		"Access-Control-Expose-Headers":    "X-Request-Id,Retry-After",
		"Access-Control-Max-Age":           "600",
	}
	for name, expected := range expectedHeaders {
		if actual := rec.Header().Get(name); actual != expected {
			t.Errorf("preflight %s = %q, want %q", name, actual, expected)
		}
	}
	if rec.Header().Get("X-Content-Type-Options") != "" {
		t.Fatal("CORS preflight must not continue into security middleware")
	}

	rec = request(router, http.MethodGet, "/v1/meta", map[string]string{
		"Origin": "https://evil.example.com",
	})
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("disallowed origin was reflected")
	}
	if rec.Header().Get("Access-Control-Allow-Credentials") != "true" ||
		rec.Header().Get("X-Content-Type-Options") != "nosniff" ||
		rec.Header().Get("Content-Security-Policy") == "" {
		t.Fatalf("meta headers = %v", rec.Header())
	}

	rec = request(router, http.MethodGet, "/health", map[string]string{
		"Origin": "https://web.example.com",
	})
	if rec.Header().Get("Access-Control-Allow-Origin") != "" ||
		rec.Header().Get("Access-Control-Allow-Credentials") != "" ||
		rec.Header().Get("X-Frame-Options") != "" {
		t.Fatalf("health leaked CORS or security headers: %v", rec.Header())
	}
}

func TestHeadUsesGetStatusAndHeadersWithoutBody(t *testing.T) {
	for _, path := range []string{"/health", "/healthz", "/readyz", "/v1/meta", "/v1/unknown"} {
		t.Run(path, func(t *testing.T) {
			router := newContractRouter(Options{})
			getResponse := request(router, http.MethodGet, path, nil)
			headResponse := request(router, http.MethodHead, path, nil)
			if headResponse.Code != getResponse.Code {
				t.Fatalf("HEAD status = %d, GET = %d", headResponse.Code, getResponse.Code)
			}
			if headResponse.Body.Len() != 0 {
				t.Fatalf("HEAD body = %q", headResponse.Body.String())
			}
			if headResponse.Header().Get("Content-Type") != getResponse.Header().Get("Content-Type") {
				t.Fatalf("HEAD Content-Type = %q, GET = %q", headResponse.Header().Get("Content-Type"), getResponse.Header().Get("Content-Type"))
			}
		})
	}
}

func TestRecoveryReturnsLocalized500(t *testing.T) {
	router := newContractRouter(Options{})
	router.GET("/v1/test-panic", func(c *gin.Context) {
		panic("boom")
	})
	rec := request(router, http.MethodGet, "/v1/test-panic", map[string]string{
		"Accept-Language": "en-US",
		"X-Request-Id":    "panic-contract",
	})
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	body := decodeResponse(t, rec)
	if body["code"] != float64(50000) || body["data"] != nil ||
		body["message"] != "The service is temporarily unavailable" ||
		body["timestamp"] != float64(contractNow.UnixMilli()) {
		t.Fatalf("body = %v", body)
	}
	if rec.Header().Get("X-Request-Id") != "panic-contract" ||
		rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("recovery headers = %v", rec.Header())
	}
}
