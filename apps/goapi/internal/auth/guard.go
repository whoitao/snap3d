package auth

import (
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

const (
	userContextKey     = "snap3d.auth.user"
	audienceContextKey = "snap3d.auth.audience"
)

func successJSON(c *gin.Context, now func() time.Time, status int, data any) {
	c.JSON(status, response.OKAt(data, now()))
}

func failJSON(c *gin.Context, now func() time.Time, code, status int, message string, fields map[string]string) {
	if message == "" {
		c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), nil, now()))
		return
	}
	var data *response.FailureData
	if fields != nil {
		data = &response.FailureData{Fields: fields}
	}
	c.JSON(status, response.FailAt(code, message, data, now()))
}

func internalErrorJSON(c *gin.Context, now func() time.Time) {
	c.JSON(http.StatusInternalServerError, response.LocalizedFailAt(
		response.CodeInternalError,
		c.GetHeader("Accept-Language"),
		nil,
		now(),
	))
}

func unauthenticatedJSON(c *gin.Context, now func() time.Time) {
	failJSON(c, now, response.CodeUnauthorized, http.StatusUnauthorized, "", nil)
}

func forbiddenJSON(c *gin.Context, now func() time.Time) {
	failJSON(c, now, response.CodeForbidden, http.StatusForbidden, "", nil)
}

// Guard 负责会话、权限与 CSRF 校验，行为对齐 Node auth/guards.ts。
type Guard struct {
	store        Store
	secret       string
	cookieDomain string
	limiter      *RateLimiter
	now          func() time.Time
}

func NewGuard(store Store, secret, cookieDomain string, limiter *RateLimiter, now func() time.Time) *Guard {
	if now == nil {
		now = time.Now
	}
	return &Guard{store: store, secret: secret, cookieDomain: cookieDomain, limiter: limiter, now: now}
}

type sessionLookup func(c *gin.Context, audience string) (*SessionPayload, bool)

func (g *Guard) authorize(c *gin.Context, audience string) bool {
	if g.secret == "" {
		failJSON(c, g.now, response.CodeInternalError, http.StatusInternalServerError, "服务端会话密钥未配置", nil)
		return false
	}
	if g.store == nil {
		log.Printf("[snap3d-api] session lookup failed: auth store is not configured")
		internalErrorJSON(c, g.now)
		return false
	}
	payload := readAudienceSession(c, g.secret, audience, g.now())
	if payload == nil {
		unauthenticatedJSON(c, g.now)
		return false
	}
	user, err := g.store.FindUserByID(c.Request.Context(), payload.Sub)
	if err != nil {
		log.Printf("[snap3d-api] session lookup failed: %v", err)
		internalErrorJSON(c, g.now)
		return false
	}
	if user == nil || !user.IsActive {
		ClearSessionCookies(c, audience, g.cookieDomain)
		unauthenticatedJSON(c, g.now)
		return false
	}
	decision := g.limiter.Consume("user:" + user.ID)
	if !decision.Allowed {
		c.Header("Retry-After", itoa(decision.RetryAfterSeconds))
		failJSON(c, g.now, response.CodeRateLimited, http.StatusTooManyRequests, "", nil)
		return false
	}
	c.Set(userContextKey, *user)
	c.Set(audienceContextKey, audience)
	return true
}

func (g *Guard) RequireAdmin() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !g.authorize(c, AudienceAdmin) {
			c.Abort()
			return
		}
		c.Next()
	}
}

func (g *Guard) RequireWeb() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !g.authorize(c, AudienceWeb) {
			c.Abort()
			return
		}
		c.Next()
	}
}

// RequireAny 先看 Admin Cookie，再看 Web Cookie；都无有效令牌时返回 401。
func (g *Guard) RequireAny() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !g.authorizeAny(c) {
			c.Abort()
			return
		}
		c.Next()
	}
}

// authorizeAny 供 /v1/auth/session 与登出复用。
func (g *Guard) authorizeAny(c *gin.Context) bool {
	for _, audience := range []string{AudienceAdmin, AudienceWeb} {
		if readAudienceSession(c, g.secret, audience, g.now()) != nil {
			return g.authorize(c, audience)
		}
	}
	unauthenticatedJSON(c, g.now)
	return false
}

func RequirePermission(permission string, now func() time.Time) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := CurrentUser(c)
		if !ok || !HasPermission(user.Permissions, permission) {
			forbiddenJSON(c, now)
			c.Abort()
			return
		}
		c.Next()
	}
}

var mutatingMethods = map[string]struct{}{
	http.MethodPost:   {},
	http.MethodPut:    {},
	http.MethodPatch:  {},
	http.MethodDelete: {},
}

// RequireCSRF 执行双提交校验：写请求必须带回与对应受众 Cookie 同值的 x-csrf-token。
func RequireCSRF(audience string, now func() time.Time) gin.HandlerFunc {
	return func(c *gin.Context) {
		if _, ok := mutatingMethods[c.Request.Method]; ok {
			if !csrfMatches(c, audience) {
				forbiddenJSON(c, now)
				c.Abort()
				return
			}
		}
		c.Next()
	}
}

func CurrentUser(c *gin.Context) (User, bool) {
	value, ok := c.Get(userContextKey)
	if !ok {
		return User{}, false
	}
	user, ok := value.(User)
	return user, ok
}

func CurrentAudience(c *gin.Context) string {
	return c.GetString(audienceContextKey)
}

func itoa(value int) string {
	if value <= 0 {
		return "0"
	}
	digits := make([]byte, 0, 8)
	for value > 0 {
		digits = append([]byte{byte('0' + value%10)}, digits...)
		value /= 10
	}
	return string(digits)
}
