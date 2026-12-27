package middleware

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func gzipBytes(t *testing.T, value string) []byte {
	t.Helper()
	var buffer bytes.Buffer
	writer := gzip.NewWriter(&buffer)
	if _, err := writer.Write([]byte(value)); err != nil {
		t.Fatalf("write gzip: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close gzip: %v", err)
	}
	return buffer.Bytes()
}

func TestDecompressRequestGzip(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(DecompressRequest(func() time.Time { return time.Unix(0, 0) }))
	router.POST("/v1/echo", func(c *gin.Context) {
		body, err := io.ReadAll(c.Request.Body)
		if err != nil {
			t.Fatalf("read body: %v", err)
		}
		c.Data(http.StatusOK, "application/json", body)
	})

	const payload = `{"name":"压缩场景","scene":{"nodes":[]}}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/echo", bytes.NewReader(gzipBytes(t, payload)))
	req.Header.Set("Content-Encoding", "gzip")
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != payload {
		t.Fatalf("status = %d, body = %q", rec.Code, rec.Body.String())
	}
}

func TestDecompressRequestPassThroughDecodedProxyBody(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(DecompressRequest(func() time.Time { return time.Unix(0, 0) }))
	router.POST("/v1/echo", func(c *gin.Context) {
		body, err := io.ReadAll(c.Request.Body)
		if err != nil {
			t.Fatalf("read body: %v", err)
		}
		c.Data(http.StatusOK, "application/json", body)
	})

	const payload = `{"plain":true}`
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/echo", strings.NewReader(payload))
	req.Header.Set("Content-Encoding", "gzip")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != payload {
		t.Fatalf("status = %d, body = %q", rec.Code, rec.Body.String())
	}
}

func TestDecompressRequestRejectsUnsupportedEncoding(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(DecompressRequest(func() time.Time { return time.Unix(0, 0) }))
	router.POST("/v1/echo", func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v1/echo", strings.NewReader("body"))
	req.Header.Set("Content-Encoding", "br")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

func TestCORSAllowsContentEncodingHeader(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.Use(CORS([]string{"https://web.example"}))
	router.OPTIONS("/v1/echo", func(c *gin.Context) {})

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodOptions, "/v1/echo", nil)
	req.Header.Set("Origin", "https://web.example")
	router.ServeHTTP(rec, req)
	if !strings.Contains(rec.Header().Get("Access-Control-Allow-Headers"), "Content-Encoding") {
		t.Fatalf("allow headers = %q", rec.Header().Get("Access-Control-Allow-Headers"))
	}
}
