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

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
)

const (
	testWebUserID   = "22222222-2222-4222-8222-222222222222"
	testAdminUserID = "44444444-4444-4444-8444-444444444444"
)

func maxProjectsPointer(value int) *int { return &value }

func legacyWebUser() auth.User {
	return auth.User{
		ID:              testWebUserID,
		Email:           "user@snap3d.local",
		Username:        "web_user",
		DisplayName:     "Web User",
		RoleCode:        "user",
		RoleName:        "User",
		Permissions:     []string{},
		MaxProjects:     maxProjectsPointer(50),
		PreferredLocale: "zh-CN",
		IsActive:        true,
		CreatedAt:       "2025-01-01T00:00:00.000Z",
		UpdatedAt:       "2025-01-01T00:00:00.000Z",
	}
}

func adminUser(roleCode string, permissions []string) auth.User {
	return auth.User{
		ID:              testAdminUserID,
		Email:           "admin@snap3d.local",
		Username:        "admin_user",
		DisplayName:     "Admin User",
		RoleCode:        roleCode,
		RoleName:        roleCode,
		Permissions:     permissions,
		PreferredLocale: "zh-CN",
		IsActive:        true,
		CreatedAt:       "2025-01-01T00:00:00.000Z",
		UpdatedAt:       "2025-01-01T00:00:00.000Z",
	}
}

func seededAuthStore() *fakeAuthStore {
	store := newFakeAuthStore()
	store.addUser(legacyWebUser(), fixturePasswordHashForTest())
	store.addRole(auth.Role{Code: "user", Name: "User", Permissions: []string{}, MaxProjects: maxProjectsPointer(50)})
	store.addRole(auth.Role{Code: "content_admin", Name: "Content Admin", Permissions: []string{"dashboard:read", "projects:read_all"}, SortOrder: 20})
	store.addRole(auth.Role{Code: "super_admin", Name: "Super Admin", Permissions: auth.AdminPermissions, IsSystem: true, SortOrder: 1})
	store.languages = []auth.Language{
		{Code: "zh-CN", NativeName: "简体中文", Direction: "ltr", IsEnabled: true, IsDefault: true, SortOrder: 1, CreatedAt: "2025-01-01T00:00:00.000Z", UpdatedAt: "2025-01-01T00:00:00.000Z"},
		{Code: "en-US", NativeName: "English", Direction: "ltr", IsEnabled: true, IsDefault: false, SortOrder: 2, CreatedAt: "2025-01-01T00:00:00.000Z", UpdatedAt: "2025-01-01T00:00:00.000Z"},
	}
	return store
}

func fixturePasswordHashForTest() string {
	return "scrypt$AAECAwQFBgcICQoLDA0ODw$vYioTEhYod5v9X8hDQjS1mAwc4NmTWW12sKXpvaGnlEVK9nq2b4PmAHOYUu6EViM_CX0Zi4A1bq2yoCm1Iqgog"
}

func authRouterWith(store *fakeAuthStore) http.Handler {
	return NewRouter(Options{
		Version:       "0.1.0",
		StartedAt:     contractNow.Add(-5 * time.Second),
		Now:           func() time.Time { return contractNow },
		AuthStore:     store,
		SessionSecret: testSessionSecret,
	})
}

func webToken(user auth.User) string {
	return auth.CreateSessionToken(auth.SessionPayload{
		Sub:   user.ID,
		Email: user.Email,
		Aud:   auth.AudienceWeb,
		Exp:   contractNow.Add(8 * time.Hour).UnixMilli(),
	}, testSessionSecret)
}

func adminToken(user auth.User) string {
	return auth.CreateSessionToken(auth.SessionPayload{
		Sub:   user.ID,
		Email: user.Email,
		Aud:   auth.AudienceAdmin,
		Exp:   contractNow.Add(8 * time.Hour).UnixMilli(),
	}, testSessionSecret)
}

func jsonRequest(router http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func webHeaders(user auth.User, csrf string) map[string]string {
	headers := map[string]string{"Cookie": "s3d_user_session=" + webToken(user)}
	if csrf != "" {
		headers["Cookie"] += "; s3d_user_csrf=" + csrf
		headers["X-CSRF-Token"] = csrf
	}
	return headers
}

func adminHeaders(user auth.User, csrf string) map[string]string {
	headers := map[string]string{"Cookie": "s3d_admin_session=" + adminToken(user)}
	if csrf != "" {
		headers["Cookie"] += "; s3d_admin_csrf=" + csrf
		headers["X-CSRF-Token"] = csrf
	}
	return headers
}

func setCookies(rec *httptest.ResponseRecorder) []string {
	return rec.Header().Values("Set-Cookie")
}

func hasCookie(cookies []string, name string) bool {
	for _, cookie := range cookies {
		if strings.HasPrefix(cookie, name+"=") {
			return true
		}
	}
	return false
}

func TestAuthSessionGoldenReplay(t *testing.T) {
	data, err := os.ReadFile("../../../api/testdata/contract/node-baseline.json")
	if err != nil {
		t.Fatalf("read Node fixture: %v", err)
	}
	var fixture fixtureFile
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	now, err := time.Parse(time.RFC3339Nano, fixture.Clock)
	if err != nil {
		t.Fatal(err)
	}

	count := 0
	for _, testCase := range fixture.Cases {
		if testCase.Scenario != "auth-session" {
			continue
		}
		count++
		t.Run(testCase.Name, func(t *testing.T) {
			store := seededAuthStore()
			router := NewRouter(Options{
				Version:       "0.1.0",
				StartedAt:     now.Add(-5 * time.Second),
				Now:           func() time.Time { return now },
				AuthStore:     store,
				SessionSecret: fixture.SessionSecret,
			})
			var body *strings.Reader
			if testCase.Body != nil {
				encoded, err := json.Marshal(testCase.Body)
				if err != nil {
					t.Fatal(err)
				}
				body = strings.NewReader(string(encoded))
			} else {
				body = strings.NewReader("")
			}
			req := httptest.NewRequest(testCase.Method, testCase.Path, body)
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
			var actual any
			if err := json.Unmarshal(rec.Body.Bytes(), &actual); err != nil {
				t.Fatalf("decode %q: %v", rec.Body.String(), err)
			}
			if !reflect.DeepEqual(actual, testCase.Expected.Body) {
				actualJSON, _ := json.Marshal(actual)
				expectedJSON, _ := json.Marshal(testCase.Expected.Body)
				t.Fatalf("body mismatch\nactual:   %s\nexpected: %s", actualJSON, expectedJSON)
			}
			for name, expected := range testCase.Expected.Headers {
				if actual := rec.Header().Get(name); actual != expected {
					t.Errorf("header %s = %q, want %q", name, actual, expected)
				}
			}
		})
	}
	if count != 2 {
		t.Fatalf("auth-session golden cases = %d, want 2", count)
	}
}

func TestSessionRequiresMatchingAudience(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)

	rec := request(router, http.MethodGet, "/v1/auth/session", nil)
	if rec.Code != http.StatusUnauthorized || decodeResponse(t, rec)["code"] != float64(40100) {
		t.Fatalf("未登录响应 = %d %s", rec.Code, rec.Body.String())
	}

	web := legacyWebUser()
	rec = request(router, http.MethodGet, "/v1/auth/session?audience=admin", map[string]string{"Cookie": "s3d_user_session=" + webToken(web)})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("web 会话访问 admin 受众 = %d", rec.Code)
	}
	admin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(admin, "")
	rec = request(router, http.MethodGet, "/v1/auth/session?audience=web", map[string]string{"Cookie": "s3d_admin_session=" + adminToken(admin)})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("admin 会话访问 web 受众 = %d", rec.Code)
	}
	rec = request(router, http.MethodGet, "/v1/auth/session", map[string]string{"Cookie": "s3d_admin_session=" + adminToken(admin)})
	if rec.Code != http.StatusOK {
		t.Fatalf("自动识别受众失败 = %d %s", rec.Code, rec.Body.String())
	}
}

func TestInactiveUserClearsCookies(t *testing.T) {
	store := seededAuthStore()
	inactive := legacyWebUser()
	inactive.IsActive = false
	store.addUser(inactive, fixturePasswordHashForTest())
	rec := request(authRouterWith(store), http.MethodGet, "/v1/auth/session", map[string]string{
		"Cookie": "s3d_user_session=" + webToken(inactive),
	})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("停用账号响应 = %d", rec.Code)
	}
	if !hasCookie(setCookies(rec), "s3d_user_session") {
		t.Fatal("停用账号未清理会话 Cookie")
	}
}

func TestLoginSetsCookiesAndAudits(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	rec := jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"user@snap3d.local","password":"Password123"}`, map[string]string{
		"Origin":          "http://localhost:3002",
		"X-Forwarded-For": "203.0.113.10",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("登录响应 = %d %s", rec.Code, rec.Body.String())
	}
	body := decodeResponse(t, rec)
	data := body["data"].(map[string]any)
	if data["audience"] != "web" {
		t.Fatalf("web 登录受众 = %v", data["audience"])
	}
	cookies := setCookies(rec)
	if !hasCookie(cookies, "s3d_user_session") || !hasCookie(cookies, "s3d_user_csrf") {
		t.Fatalf("登录未写入双 Cookie: %v", cookies)
	}
	for _, cookie := range cookies {
		if strings.HasPrefix(cookie, "s3d_user_session=") && !strings.Contains(cookie, "HttpOnly") {
			t.Fatalf("会话 Cookie 缺少 HttpOnly: %s", cookie)
		}
		if strings.HasPrefix(cookie, "s3d_user_session=") && !strings.Contains(cookie, "SameSite=Lax") {
			t.Fatalf("同域会话 Cookie 应为 SameSite=Lax: %s", cookie)
		}
	}
	if len(store.auditsByAction("auth.login")) != 1 {
		t.Fatal("登录未写审计")
	}

	admin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(admin, fixturePasswordHashForTest())
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"admin_user","password":"Password123","remember":true}`, map[string]string{
		"Origin":          "http://localhost:6033",
		"X-Forwarded-For": "203.0.113.11",
	})
	if rec.Code != http.StatusOK || !hasCookie(setCookies(rec), "s3d_admin_session") {
		t.Fatalf("admin 登录 = %d %v", rec.Code, setCookies(rec))
	}
}

func TestLoginFailuresAreAuditedAndRateLimited(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	headers := map[string]string{"X-Forwarded-For": "198.51.100.7"}
	for attempt := 1; attempt <= 5; attempt++ {
		rec := jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"user@snap3d.local","password":"WrongPass1"}`, headers)
		if rec.Code != http.StatusUnauthorized || decodeResponse(t, rec)["message"] != "邮箱或密码错误" {
			t.Fatalf("第 %d 次失败响应 = %d %s", attempt, rec.Code, rec.Body.String())
		}
	}
	if len(store.auditsByAction("auth.login_failed")) != 5 {
		t.Fatalf("失败审计 = %d", len(store.auditsByAction("auth.login_failed")))
	}
	rec := jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"user@snap3d.local","password":"Password123"}`, headers)
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("限流响应 = %d %v", rec.Code, rec.Header())
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"user@snap3d.local","password":"Password123"}`, map[string]string{
		"X-Forwarded-For": "198.51.100.8",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("其他 IP 登录受影响 = %d %s", rec.Code, rec.Body.String())
	}
}

func TestInactiveAccountCannotLogin(t *testing.T) {
	store := seededAuthStore()
	inactive := legacyWebUser()
	inactive.IsActive = false
	store.addUser(inactive, fixturePasswordHashForTest())
	rec := jsonRequest(authRouterWith(store), http.MethodPost, "/v1/auth/login",
		`{"identifier":"user@snap3d.local","password":"Password123"}`,
		map[string]string{"X-Forwarded-For": "198.51.100.9"})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("停用账号登录 = %d", rec.Code)
	}
	if cookies := setCookies(rec); hasCookie(cookies, "s3d_user_session") {
		t.Fatalf("停用账号不应写入会话: %v", cookies)
	}
}

func TestRegisterRejectsDuplicateAndCreatesSession(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	rec := jsonRequest(router, http.MethodPost, "/v1/auth/register", `{"email":"user@snap3d.local","password":"Password123"}`, nil)
	if rec.Code != http.StatusConflict {
		t.Fatalf("重复邮箱响应 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/register", `{"email":"new@snap3d.local","password":"Password123"}`, map[string]string{
		"Accept-Language": "en-US",
	})
	if rec.Code != http.StatusCreated {
		t.Fatalf("注册响应 = %d %s", rec.Code, rec.Body.String())
	}
	data := decodeResponse(t, rec)["data"].(map[string]any)
	user := data["user"].(map[string]any)
	if user["email"] != "new@snap3d.local" || user["roleCode"] != "user" || data["audience"] != "web" {
		t.Fatalf("注册返回 = %v", data)
	}
	if !hasCookie(setCookies(rec), "s3d_user_session") {
		t.Fatal("注册后未建立 Web 会话")
	}
	if len(store.auditsByAction("auth.register")) != 1 {
		t.Fatal("注册未写审计")
	}
}

func TestRegisterRejectsDisallowedOrigin(t *testing.T) {
	rec := jsonRequest(authRouterWith(seededAuthStore()), http.MethodPost, "/v1/auth/register",
		`{"email":"new@snap3d.local","password":"Password123"}`,
		map[string]string{"Origin": "https://evil.example.com"})
	if rec.Code != http.StatusForbidden {
		t.Fatalf("非法 Origin 注册 = %d", rec.Code)
	}
}

func TestLogoutRequiresCSRFAndClearsSessions(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	web := legacyWebUser()

	rec := jsonRequest(router, http.MethodPost, "/v1/auth/logout", "", webHeaders(web, ""))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("无 CSRF 登出 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/logout", "", webHeaders(web, "csrf-1"))
	if rec.Code != http.StatusOK {
		t.Fatalf("登出响应 = %d %s", rec.Code, rec.Body.String())
	}
	cookies := setCookies(rec)
	if !hasCookie(cookies, "s3d_user_session") || !hasCookie(cookies, "s3d_user_csrf") {
		t.Fatalf("登出未清理 Cookie: %v", cookies)
	}
	for _, cookie := range cookies {
		if strings.HasPrefix(cookie, "s3d_user_session=") && !strings.Contains(cookie, "Max-Age=0") && !strings.Contains(cookie, "Expires=") {
			t.Fatalf("登出 Cookie 未失效: %s", cookie)
		}
	}
	if len(store.auditsByAction("auth.logout")) != 1 {
		t.Fatal("登出未写审计")
	}
}

func TestProfileAndPasswordFlow(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	web := legacyWebUser()

	rec := jsonRequest(router, http.MethodPatch, "/v1/auth/profile", `{"displayName":"New Name"}`, webHeaders(web, ""))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("无 CSRF 修改资料 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPatch, "/v1/auth/profile", `{"displayName":"New Name","preferredLocale":"en-US"}`, webHeaders(web, "csrf-2"))
	if rec.Code != http.StatusOK {
		t.Fatalf("修改资料响应 = %d %s", rec.Code, rec.Body.String())
	}
	data := decodeResponse(t, rec)["data"].(map[string]any)
	if data["user"].(map[string]any)["displayName"] != "New Name" {
		t.Fatalf("资料未更新: %v", data)
	}

	rec = jsonRequest(router, http.MethodPost, "/v1/auth/password", `{"currentPassword":"wrong","newPassword":"NewPassword1"}`, webHeaders(web, "csrf-3"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("错误当前密码 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/password", `{"currentPassword":"Password123","newPassword":"NewPassword1"}`, webHeaders(web, "csrf-4"))
	if rec.Code != http.StatusOK {
		t.Fatalf("修改密码响应 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/auth/login", `{"identifier":"user@snap3d.local","password":"NewPassword1"}`, map[string]string{
		"X-Forwarded-For": "198.51.100.20",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("新密码登录失败 = %d %s", rec.Code, rec.Body.String())
	}
}
