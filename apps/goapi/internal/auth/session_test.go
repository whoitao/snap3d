package auth

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

// 与 apps/goapi/testdata/contract/node-baseline.json 的 passwordVector 一致。
const fixturePassword = "Password123"
const fixturePasswordHash = "scrypt$AAECAwQFBgcICQoLDA0ODw$vYioTEhYod5v9X8hDQjS1mAwc4NmTWW12sKXpvaGnlEVK9nq2b4PmAHOYUu6EViM_CX0Zi4A1bq2yoCm1Iqgog"

func TestVerifyPasswordAcceptsLegacyNodeHash(t *testing.T) {
	if !VerifyPassword(fixturePassword, fixturePasswordHash) {
		t.Fatal("Node scrypt 哈希校验失败")
	}
	if VerifyPassword("wrong-password", fixturePasswordHash) {
		t.Fatal("错误密码被接受")
	}
	for _, malformed := range []string{"", "plain", "scrypt$only", "bcrypt$AA$BB", "scrypt$!!!$???"} {
		if VerifyPassword(fixturePassword, malformed) {
			t.Fatalf("非法哈希被接受: %q", malformed)
		}
	}
}

func TestHashPasswordRoundTrip(t *testing.T) {
	hash, err := HashPassword(fixturePassword)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "scrypt$") || len(strings.Split(hash, "$")) != 3 {
		t.Fatalf("哈希格式 = %q", hash)
	}
	if !VerifyPassword(fixturePassword, hash) {
		t.Fatal("自生成哈希校验失败")
	}
	if VerifyPassword("Password124", hash) {
		t.Fatal("错误密码通过了自生成哈希校验")
	}
}

func TestValidatePasswordPolicy(t *testing.T) {
	for _, testCase := range []struct{ password, message string }{
		{password: "short1", message: "密码至少 8 个字符"},
		{password: "12345678", message: "密码需包含字母"},
		{password: "abcdefgh", message: "密码需包含数字"},
		{password: "Password123", message: ""},
	} {
		if actual := ValidatePassword(testCase.password); actual != testCase.message {
			t.Errorf("ValidatePassword(%q) = %q, want %q", testCase.password, actual, testCase.message)
		}
	}
	if message := ValidatePassword(strings.Repeat("a", 200) + "1"); message != "Too big: expected string to have <=200 characters" {
		t.Errorf("超长密码提示 = %q", message)
	}
}

func TestSessionTokenRoundTripAndTampering(t *testing.T) {
	now := time.Date(2025, 12, 25, 0, 0, 0, 0, time.UTC)
	payload := SessionPayload{Sub: "user-1", Email: "user@snap3d.local", Aud: AudienceWeb, Exp: now.Add(time.Hour).UnixMilli()}
	token := CreateSessionToken(payload, "secret")
	verified := VerifySessionToken(token, "secret", AudienceWeb, now)
	if verified == nil || verified.Sub != payload.Sub || verified.Aud != AudienceWeb {
		t.Fatalf("往返校验失败: %#v", verified)
	}
	if VerifySessionToken(token, "other-secret", AudienceWeb, now) != nil {
		t.Fatal("错误密钥通过了校验")
	}
	if VerifySessionToken(token, "secret", AudienceAdmin, now) != nil {
		t.Fatal("受众不匹配通过了校验")
	}
	if VerifySessionToken(token, "secret", AudienceWeb, now.Add(2*time.Hour)) != nil {
		t.Fatal("过期令牌通过了校验")
	}

	parts := strings.Split(token, ".")
	tampered, _ := json.Marshal(SessionPayload{Sub: "user-2", Email: payload.Email, Aud: payload.Aud, Exp: payload.Exp})
	if VerifySessionToken(rawURL.EncodeToString(tampered)+"."+parts[1], "secret", AudienceWeb, now) != nil {
		t.Fatal("被篡改的载荷通过了校验")
	}
	for _, invalid := range []string{"", "only-one-part", ".", "a.b.c"} {
		if VerifySessionToken(invalid, "secret", AudienceWeb, now) != nil {
			t.Fatalf("非法令牌被接受: %q", invalid)
		}
	}
}

// 历史 Node Cookie 必须继续可用，这是共存期最关键的一条兼容约束。
func TestVerifyLegacyFixtureToken(t *testing.T) {
	const legacy = "eyJzdWIiOiIyMjIyMjIyMi0yMjIyLTQyMjItODIyMi0yMjIyMjIyMjIyMjIiLCJlbWFpbCI6InVzZXJAc25hcDNkLmxvY2FsIiwiYXVkIjoid2ViIiwiZXhwIjoxNzY2NzA3MjAwMDAwfQ.7w3ThwTMnHjmkLH1WXAgulA9Ab7U1FUskF38OuJa2Vg"
	now := time.Date(2025, 12, 25, 0, 0, 0, 0, time.UTC)
	payload := VerifySessionToken(legacy, "snap3d-contract-secret", AudienceWeb, now)
	if payload == nil || payload.Sub != "22222222-2222-4222-8222-222222222222" || payload.Email != "user@snap3d.local" {
		t.Fatalf("历史令牌解析失败: %#v", payload)
	}
}

func TestReadCookieValuesKeepsDuplicates(t *testing.T) {
	gin.SetMode(gin.TestMode)
	context, _ := gin.CreateTestContext(httptest.NewRecorder())
	context.Request = httptest.NewRequest("GET", "/", nil)
	context.Request.Header.Set("Cookie", "a=1; s3d_user_session=first; b=2; s3d_user_session=second")
	values := ReadCookieValues(context, SessionCookieWeb)
	if len(values) != 2 || values[0] != "first" || values[1] != "second" {
		t.Fatalf("cookie 值 = %v", values)
	}
	if ReadCookieValues(context, "missing") != nil {
		t.Fatal("不存在的 cookie 返回了值")
	}
}

func TestCSRFMatching(t *testing.T) {
	gin.SetMode(gin.TestMode)
	context, _ := gin.CreateTestContext(httptest.NewRecorder())
	context.Request = httptest.NewRequest("POST", "/", nil)
	context.Request.Header.Set("Cookie", "s3d_user_csrf=token-1")
	if csrfMatches(context, AudienceWeb) {
		t.Fatal("缺少 header 时 CSRF 通过了校验")
	}
	context.Request.Header.Set("X-CSRF-Token", "token-1")
	if !csrfMatches(context, AudienceWeb) {
		t.Fatal("匹配的 CSRF 未通过校验")
	}
	if csrfMatches(context, AudienceAdmin) {
		t.Fatal("跨受众 CSRF 通过了校验")
	}
}

func TestNormalizeCookieDomain(t *testing.T) {
	for input, expected := range map[string]string{
		"":                    "",
		"snap3d.example.com":  "snap3d.example.com",
		".snap3d.example.com": ".snap3d.example.com",
		"localhost":           "",
		"http://example.com":  "",
		"bad domain":          "",
	} {
		if actual := NormalizeCookieDomain(input); actual != expected {
			t.Errorf("NormalizeCookieDomain(%q) = %q, want %q", input, actual, expected)
		}
	}
}

func TestRateLimiterWindow(t *testing.T) {
	now := time.Date(2025, 12, 25, 0, 0, 0, 0, time.UTC)
	limiter := NewRateLimiter(2, time.Minute, func() time.Time { return now })
	if !limiter.Consume("ip").Allowed || !limiter.Consume("ip").Allowed {
		t.Fatal("前两次请求应放行")
	}
	blocked := limiter.Consume("ip")
	if blocked.Allowed || blocked.RetryAfterSeconds != 60 {
		t.Fatalf("第三次请求 = %#v", blocked)
	}
	if !limiter.Consume("other").Allowed {
		t.Fatal("不同 key 应独立计数")
	}
	now = now.Add(time.Minute)
	if !limiter.Consume("ip").Allowed {
		t.Fatal("窗口结束后应重新放行")
	}
	limiter.Reset("ip")
	if !limiter.Consume("ip").Allowed {
		t.Fatal("重置后应放行")
	}
}
