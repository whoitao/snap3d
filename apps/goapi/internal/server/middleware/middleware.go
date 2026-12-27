package middleware

import (
	"bufio"
	"compress/gzip"
	"crypto/rand"
	"fmt"
	"io"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

const RequestIDKey = "snap3d.request_id"

var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		requestID := c.GetHeader("X-Request-Id")
		if !requestIDPattern.MatchString(requestID) {
			requestID = newUUID()
		}
		c.Set(RequestIDKey, requestID)
		c.Header("X-Request-Id", requestID)
		c.Next()
	}
}

func newUUID() string {
	var value [16]byte
	if _, err := rand.Read(value[:]); err != nil {
		panic(err)
	}
	value[6] = (value[6] & 0x0f) | 0x40
	value[8] = (value[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		value[0:4], value[4:6], value[6:8], value[8:10], value[10:16])
}

// CORS 只在 /v1/* 上生效，行为与 Hono cors 中间件保持一致。
func CORS(allowedOrigins []string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, origin := range allowedOrigins {
		if origin != "" {
			allowed[origin] = struct{}{}
		}
	}

	return func(c *gin.Context) {
		if !strings.HasPrefix(c.Request.URL.Path, "/v1/") {
			c.Next()
			return
		}

		headers := c.Writer.Header()
		origin := c.GetHeader("Origin")
		if _, ok := allowed[origin]; ok && origin != "" {
			headers.Set("Access-Control-Allow-Origin", origin)
		}
		headers.Set("Access-Control-Allow-Credentials", "true")
		headers.Set("Access-Control-Expose-Headers", "X-Request-Id,Retry-After")

		if c.Request.Method == http.MethodOptions {
			headers.Add("Vary", "Origin")
			headers.Set("Access-Control-Max-Age", "600")
			headers.Set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
			headers.Set("Access-Control-Allow-Headers", "Content-Type,Content-Encoding,X-CSRF-Token,X-Request-Id,X-Snap3D-Capabilities,Authorization,If-Match")
			headers.Add("Vary", "Access-Control-Request-Headers")
			c.AbortWithStatus(http.StatusNoContent)
			return
		}

		headers.Add("Vary", "Origin")
		c.Next()
	}
}

// SecurityHeaders 保留 Node 基座的安全头；健康检查在该中间件注册之前挂载。
func SecurityHeaders() gin.HandlerFunc {
	return func(c *gin.Context) {
		headers := c.Writer.Header()
		headers.Set("X-Content-Type-Options", "nosniff")
		headers.Set("X-Frame-Options", "DENY")
		headers.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		headers.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		if strings.HasPrefix(c.Request.URL.Path, "/v1/") {
			headers.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https:; connect-src 'self' https:; style-src 'self' 'unsafe-inline'")
		}
		c.Next()
	}
}

func Recovery(now func() time.Time) gin.HandlerFunc {
	return gin.CustomRecovery(func(c *gin.Context, recovered any) {
		log.Printf("[snap3d-api] unexpected error request_id=%s: %v", c.GetString(RequestIDKey), recovered)
		c.JSON(http.StatusInternalServerError, response.LocalizedFailAt(
			response.CodeInternalError,
			c.GetHeader("Accept-Language"),
			nil,
			now(),
		))
		c.Abort()
	})
}

// SuppressHeadBody 对齐 Hono 将 HEAD 分派到 GET、但响应体为空的契约。
func SuppressHeadBody() gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method == http.MethodHead {
			c.Writer = &headResponseWriter{ResponseWriter: c.Writer}
		}
		c.Next()
	}
}

type headResponseWriter struct {
	gin.ResponseWriter
}

func (w *headResponseWriter) Write(data []byte) (int, error) {
	w.WriteHeaderNow()
	return len(data), nil
}

func (w *headResponseWriter) WriteString(data string) (int, error) {
	w.WriteHeaderNow()
	return len(data), nil
}

// DecompressRequest 解压 gzip 请求体（大场景保存请求压缩后上传，降低入站流量）。
// 仅处理 /v1/* 的写请求；不支持的 Content-Encoding 返回 415。
// 若请求体已被边缘代理解压（不再是 gzip 魔数）则直接透传，避免重复解压失败。
func DecompressRequest(now func() time.Time) gin.HandlerFunc {
	return func(c *gin.Context) {
		encoding := strings.ToLower(strings.TrimSpace(c.GetHeader("Content-Encoding")))
		if encoding == "" || encoding == "identity" ||
			!strings.HasPrefix(c.Request.URL.Path, "/v1/") ||
			c.Request.Body == nil || c.Request.Method == http.MethodGet || c.Request.Method == http.MethodHead {
			c.Next()
			return
		}
		if encoding != "gzip" {
			c.AbortWithStatusJSON(http.StatusUnsupportedMediaType, response.LocalizedFailAt(
				response.CodeUnsupportedFormat,
				c.GetHeader("Accept-Language"),
				nil,
				now(),
			))
			return
		}

		buffered := bufio.NewReader(c.Request.Body)
		magic, peekErr := buffered.Peek(2)
		if len(magic) < 2 || magic[0] != 0x1f || magic[1] != 0x8b {
			// 已被代理解压或空请求体：按原文交给业务层校验。
			c.Request.Body = io.NopCloser(buffered)
			c.Next()
			return
		}
		reader, err := gzip.NewReader(buffered)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusBadRequest, response.LocalizedFailAt(
				response.CodeValidationFailed,
				c.GetHeader("Accept-Language"),
				nil,
				now(),
			))
			return
		}
		_ = peekErr
		c.Request.Body = &decompressedBody{Reader: reader, close: c.Request.Body.Close}
		c.Request.ContentLength = -1
		c.Request.Header.Del("Content-Encoding")
		c.Request.Header.Del("Content-Length")
		c.Next()
	}
}

type decompressedBody struct {
	io.Reader
	close func() error
}

func (b *decompressedBody) Close() error {
	_ = b.close()
	return nil
}
