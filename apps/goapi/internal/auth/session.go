package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	SessionTTLSeconds         = 8 * 60 * 60
	RememberSessionTTLSeconds = 30 * 24 * 60 * 60
)

var cookieDomainPattern = regexp.MustCompile(`(?i)^\.?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$`)

type SessionPayload struct {
	Sub   string `json:"sub"`
	Email string `json:"email"`
	Aud   string `json:"aud"`
	Exp   int64  `json:"exp"`
}

func sessionCookieName(audience string) string {
	if audience == AudienceWeb {
		return SessionCookieWeb
	}
	return SessionCookieAdmin
}

func csrfCookieName(audience string) string {
	if audience == AudienceWeb {
		return CSRFCookieWeb
	}
	return CSRFCookieAdmin
}

func signToken(body, secret string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(body))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// CreateSessionToken 与 Node 的 base64url(payload).HMAC-SHA256 完全一致。
func CreateSessionToken(payload SessionPayload, secret string) string {
	encoded, _ := json.Marshal(payload)
	body := base64.RawURLEncoding.EncodeToString(encoded)
	return body + "." + signToken(body, secret)
}

func VerifySessionToken(token, secret, expectedAudience string, now time.Time) *SessionPayload {
	parts := strings.Split(token, ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return nil
	}
	provided := []byte(parts[1])
	computed := []byte(signToken(parts[0], secret))
	if len(provided) != len(computed) || !hmac.Equal(provided, computed) {
		return nil
	}
	decoded, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil
	}
	var payload SessionPayload
	if err := json.Unmarshal(decoded, &payload); err != nil {
		return nil
	}
	if payload.Sub == "" || payload.Email == "" || payload.Aud == "" || payload.Exp == 0 {
		return nil
	}
	if payload.Exp <= now.UnixMilli() {
		return nil
	}
	if expectedAudience != "" && payload.Aud != expectedAudience {
		return nil
	}
	return &payload
}

func NewCSRFToken() string {
	value := make([]byte, 24)
	if _, err := rand.Read(value); err != nil {
		panic(err)
	}
	return base64.RawURLEncoding.EncodeToString(value)
}

// ReadCookieValues 读取同名 Cookie 的全部候选值；父域与 host-only 可能并存。
func ReadCookieValues(c *gin.Context, name string) []string {
	header := c.GetHeader("Cookie")
	if header == "" {
		return nil
	}
	values := make([]string, 0, 2)
	for _, pair := range strings.Split(header, ";") {
		separator := strings.Index(pair, "=")
		if separator == -1 {
			continue
		}
		if strings.TrimSpace(pair[:separator]) != name {
			continue
		}
		values = append(values, strings.TrimSpace(pair[separator+1:]))
	}
	if len(values) == 0 {
		return nil
	}
	return values
}

type CookieOptions struct {
	Domain string
	Secure bool
	MaxAge int
}

func sameSiteFor(domain string) http.SameSite {
	// 同域部署用 Lax；父域跨子域必须 None（Secure 已由配置保证）。
	if domain != "" {
		return http.SameSiteNoneMode
	}
	return http.SameSiteLaxMode
}

func SetSessionCookies(c *gin.Context, audience, token, csrfToken string, options CookieOptions) {
	maxAge := options.MaxAge
	if maxAge == 0 {
		maxAge = SessionTTLSeconds
	}
	sameSite := sameSiteFor(options.Domain)
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     sessionCookieName(audience),
		Value:    token,
		Path:     "/",
		Domain:   options.Domain,
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   options.Secure,
		SameSite: sameSite,
	})
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     csrfCookieName(audience),
		Value:    csrfToken,
		Path:     "/",
		Domain:   options.Domain,
		MaxAge:   maxAge,
		HttpOnly: false,
		Secure:   options.Secure,
		SameSite: sameSite,
	})
}

func ClearSessionCookies(c *gin.Context, audience, domain string) {
	expired := time.Unix(1, 0)
	for _, name := range []string{sessionCookieName(audience), csrfCookieName(audience)} {
		http.SetCookie(c.Writer, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			Domain:   domain,
			MaxAge:   -1,
			Expires:  expired,
			HttpOnly: name == sessionCookieName(audience),
			Secure:   domain != "",
			SameSite: sameSiteFor(domain),
		})
	}
	// 父域模式下一并清理历史 host-only Cookie，避免同名旧值遮挡。
	if domain != "" {
		for _, name := range []string{sessionCookieName(audience), csrfCookieName(audience)} {
			http.SetCookie(c.Writer, &http.Cookie{
				Name:     name,
				Value:    "",
				Path:     "/",
				MaxAge:   -1,
				Expires:  expired,
				HttpOnly: name == sessionCookieName(audience),
			})
		}
	}
}

// NormalizeCookieDomain 仅接受域名形态，非法值忽略并记录日志。
func NormalizeCookieDomain(value string) string {
	domain := strings.TrimSpace(value)
	if domain == "" {
		return ""
	}
	if !cookieDomainPattern.MatchString(domain) {
		log.Printf("[snap3d-api] COOKIE_DOMAIN 不是合法域名，已忽略 %s", domain)
		return ""
	}
	return domain
}

func readAudienceSession(c *gin.Context, secret, audience string, now time.Time) *SessionPayload {
	tokens := ReadCookieValues(c, sessionCookieName(audience))
	for index := len(tokens) - 1; index >= 0; index-- {
		if payload := VerifySessionToken(tokens[index], secret, audience, now); payload != nil {
			return payload
		}
	}
	return nil
}

func csrfMatches(c *gin.Context, audience string) bool {
	headerToken := c.GetHeader("X-CSRF-Token")
	if headerToken == "" {
		return false
	}
	for _, value := range ReadCookieValues(c, csrfCookieName(audience)) {
		if value == headerToken {
			return true
		}
	}
	return false
}
