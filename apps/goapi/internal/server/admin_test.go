package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
)

func TestAdminRequiresAdminSessionAndPermission(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	web := legacyWebUser()
	admin := adminUser("content_admin", []string{"dashboard:read"})
	store.addUser(admin, "")

	rec := request(router, http.MethodGet, "/v1/admin/users", map[string]string{"Cookie": "s3d_user_session=" + webToken(web)})
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("Web 会话访问 Admin = %d", rec.Code)
	}
	rec = request(router, http.MethodGet, "/v1/admin/users", nil)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("未登录访问 Admin = %d", rec.Code)
	}
	rec = requestWith(router, http.MethodGet, "/v1/admin/users", adminHeaders(admin, ""))
	if rec.Code != http.StatusForbidden || decodeResponse(t, rec)["code"] != float64(40300) {
		t.Fatalf("缺少 users:read = %d %s", rec.Code, rec.Body.String())
	}

	reader := adminUser("content_admin", []string{"users:read"})
	store.addUser(reader, "")
	rec = requestWith(router, http.MethodGet, "/v1/admin/users", adminHeaders(reader, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("具备 users:read = %d %s", rec.Code, rec.Body.String())
	}
	data := decodeResponse(t, rec)["data"].(map[string]any)
	pagination := data["pagination"].(map[string]any)
	if pagination["page"] != float64(1) || pagination["limit"] != float64(20) || pagination["total"] == nil {
		t.Fatalf("分页结构 = %v", pagination)
	}
}

func TestAdminWriteRequiresCSRFAndPermission(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	writer := adminUser("content_admin", []string{"users:read", "users:write"})
	store.addUser(writer, "")

	body := `{"email":"created@snap3d.local","username":"created_user","displayName":"Created","password":"Password123","roleCode":"user"}`
	rec := jsonRequest(router, http.MethodPost, "/v1/admin/users", body, adminHeaders(writer, ""))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("无 CSRF 创建用户 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/users", body, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusCreated {
		t.Fatalf("创建用户 = %d %s", rec.Code, rec.Body.String())
	}
	created := decodeResponse(t, rec)["data"].(map[string]any)
	if created["email"] != "created@snap3d.local" || created["roleCode"] != "user" {
		t.Fatalf("创建结果 = %v", created)
	}
	if len(store.auditsByAction("user.create")) != 1 {
		t.Fatal("创建用户未写审计")
	}

	rec = jsonRequest(router, http.MethodPost, "/v1/admin/users", body, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("重复邮箱 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/users",
		`{"email":"other@snap3d.local","username":"other_user","displayName":"Other","password":"Password123","roleCode":"ghost"}`,
		adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("不存在角色 = %d %s", rec.Code, rec.Body.String())
	}

	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/users/not-a-uuid", `{"displayName":"X"}`, adminHeaders(writer, "csrf-admin"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("非法用户 ID = %d", rec.Code)
	}
}

func TestAdminUserGovernanceGuards(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	superAdmin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(superAdmin, "")

	rec := jsonRequest(router, http.MethodPatch, "/v1/admin/users/"+superAdmin.ID, `{"isActive":false}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("停用当前账号 = %d %s", rec.Code, rec.Body.String())
	}
	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/users/"+superAdmin.ID, `{"roleCode":"content_admin"}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("降级最后一个超级管理员 = %d %s", rec.Code, rec.Body.String())
	}

	second := adminUser("super_admin", auth.AdminPermissions)
	second.ID = "55555555-5555-4555-8555-555555555555"
	second.Email = "second-admin@snap3d.local"
	second.Username = "second_admin"
	store.addUser(second, "")
	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/users/"+superAdmin.ID, `{"roleCode":"content_admin"}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("存在其他超级管理员时降级 = %d %s", rec.Code, rec.Body.String())
	}
	if len(store.auditsByAction("user.update")) != 1 {
		t.Fatal("更新用户未写审计")
	}
}

func TestAdminRoleGuardsSuperAdminPermissions(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	superAdmin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(superAdmin, "")

	rec := jsonRequest(router, http.MethodPatch, "/v1/admin/roles/super_admin", `{"permissions":["dashboard:read"]}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("超级管理员缺失权限 = %d %s", rec.Code, rec.Body.String())
	}
	full, _ := jsonBody(map[string]any{"permissions": auth.AdminPermissions})
	rec = jsonRequest(router, http.MethodPatch, "/v1/admin/roles/super_admin", full, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("完整权限更新 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodGet, "/v1/admin/roles", adminHeaders(superAdmin, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("角色列表 = %d", rec.Code)
	}
	if items := decodeResponse(t, rec)["data"].(map[string]any)["items"].([]any); len(items) != 3 {
		t.Fatalf("角色数量 = %d", len(items))
	}
}

func TestApiKeysSkipCSRFButEnforceQuota(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	web := legacyWebUser()

	body := `{"name":"CLI","prefix":"sk_test_","scopes":["projects.read"]}`
	rec := jsonRequest(router, http.MethodPost, "/v1/api-keys", body, webHeaders(web, ""))
	if rec.Code != http.StatusCreated {
		t.Fatalf("API Key 创建（无 CSRF）= %d %s", rec.Code, rec.Body.String())
	}
	created := decodeResponse(t, rec)["data"].(map[string]any)
	preview, _ := created["keyPreview"].(string)
	if !strings.HasPrefix(preview, "sk_test_") || len(preview) <= len("sk_test_") {
		t.Fatalf("明文 Key = %q", preview)
	}
	if len(store.auditsByAction("api_key.create")) != 1 {
		t.Fatal("API Key 创建未写审计")
	}

	for index := 0; index < 9; index++ {
		rec = jsonRequest(router, http.MethodPost, "/v1/api-keys/", body, webHeaders(web, ""))
		if rec.Code != http.StatusCreated {
			t.Fatalf("第 %d 个 Key = %d", index+2, rec.Code)
		}
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/api-keys/", body, webHeaders(web, ""))
	if rec.Code != http.StatusUnprocessableEntity || decodeResponse(t, rec)["code"] != float64(42200) {
		t.Fatalf("配额限制 = %d %s", rec.Code, rec.Body.String())
	}

	rec = requestWith(router, http.MethodGet, "/v1/api-keys/", webHeaders(web, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("Key 列表 = %d", rec.Code)
	}
	items := decodeResponse(t, rec)["data"].(map[string]any)["items"].([]any)
	if len(items) != 10 {
		t.Fatalf("Key 数量 = %d", len(items))
	}

	rec = requestWith(router, http.MethodDelete, "/v1/api-keys/not-a-uuid", webHeaders(web, ""))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("非法 Key ID = %d", rec.Code)
	}
	rec = requestWith(router, http.MethodDelete, "/v1/api-keys/"+items[0].(map[string]any)["id"].(string), webHeaders(web, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("撤销 Key = %d %s", rec.Code, rec.Body.String())
	}
	if len(store.auditsByAction("api_key.revoke")) != 1 {
		t.Fatal("撤销 Key 未写审计")
	}
}

func TestLanguageManagementRules(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	superAdmin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(superAdmin, "")

	rec := jsonRequest(router, http.MethodPatch, "/v1/admin/languages/zh-CN", `{"isEnabled":false}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("停用默认语言 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodDelete, "/v1/admin/languages/zh-CN", adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("删除默认语言 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodDelete, "/v1/admin/languages/fr-FR", adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("删除不存在语言 = %d", rec.Code)
	}
	rec = jsonRequest(router, http.MethodPost, "/v1/admin/languages", `{"code":"zh-CN","nativeName":"简体中文"}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusConflict {
		t.Fatalf("重复语言代码 = %d %s", rec.Code, rec.Body.String())
	}

	rec = jsonRequest(router, http.MethodPost, "/v1/admin/languages", `{"code":"ja-JP","nativeName":"日本語","direction":"ltr","sortOrder":3}`, adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusCreated {
		t.Fatalf("创建语言 = %d %s", rec.Code, rec.Body.String())
	}
	rec = requestWith(router, http.MethodPost, "/v1/admin/languages/en-US/default", adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("设置默认语言 = %d %s", rec.Code, rec.Body.String())
	}
	updated := decodeResponse(t, rec)["data"].(map[string]any)
	if updated["code"] != "en-US" || updated["isDefault"] != true || updated["isEnabled"] != true {
		t.Fatalf("默认语言返回 = %v", updated)
	}
	rec = requestWith(router, http.MethodDelete, "/v1/admin/languages/zh-CN", adminHeaders(superAdmin, "csrf-admin"))
	if rec.Code != http.StatusOK {
		t.Fatalf("删除非默认语言 = %d %s", rec.Code, rec.Body.String())
	}
	if len(store.auditsByAction("language.set_default")) != 1 || len(store.auditsByAction("language.delete")) != 1 {
		t.Fatal("语言操作未写审计")
	}
}

func TestAdminAuditLogEndpoint(t *testing.T) {
	store := seededAuthStore()
	router := authRouterWith(store)
	superAdmin := adminUser("super_admin", auth.AdminPermissions)
	store.addUser(superAdmin, "")
	_ = store.WriteAudit(t.Context(), auth.AuditEntry{Action: "auth.login"})

	rec := requestWith(router, http.MethodGet, "/v1/admin/audit-logs?action=auth.login&limit=10", adminHeaders(superAdmin, ""))
	if rec.Code != http.StatusOK {
		t.Fatalf("审计列表 = %d %s", rec.Code, rec.Body.String())
	}
	data := decodeResponse(t, rec)["data"].(map[string]any)
	if len(data["items"].([]any)) != 1 || data["pagination"].(map[string]any)["total"] != float64(1) {
		t.Fatalf("审计返回 = %v", data)
	}
}

// —— 小工具 ——

func requestWith(router http.Handler, method, path string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func jsonBody(value any) (string, error) {
	encoded, err := json.Marshal(value)
	return string(encoded), err
}
