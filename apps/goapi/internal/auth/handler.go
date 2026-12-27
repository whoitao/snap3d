package auth

import (
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
	"github.com/whoitao/snap3d/apps/goapi/internal/server/middleware"
)

const (
	auditLogin           = "auth.login"
	auditLoginFailed     = "auth.login_failed"
	auditLogout          = "auth.logout"
	auditRegister        = "auth.register"
	auditProfileUpdate   = "auth.profile_update"
	auditPasswordChange  = "auth.password_change"
	auditUserCreate      = "user.create"
	auditUserUpdate      = "user.update"
	auditUserPassword    = "user.password_reset"
	auditRoleUpdate      = "role.update"
	auditApiKeyCreate    = "api_key.create"
	auditApiKeyRevoke    = "api_key.revoke"
	auditLanguageCreate  = "language.create"
	auditLanguageUpdate  = "language.update"
	auditLanguageDelete  = "language.delete"
	auditLanguageDefault = "language.set_default"
)

type Options struct {
	SessionSecret string
	CookieDomain  string
	SecureCookies bool
	AdminOrigin   string
	WebOrigin     string
	Now           func() time.Time
}

type Handler struct {
	store        Store
	options      Options
	now          func() time.Time
	loginLimiter *RateLimiter
	guard        *Guard
}

func NewHandler(store Store, options Options) *Handler {
	now := options.Now
	if now == nil {
		now = time.Now
	}
	loginLimiter := NewLoginRateLimiter(now)
	apiLimiter := NewAPIRateLimiter(now)
	return &Handler{
		store:        store,
		options:      options,
		now:          now,
		loginLimiter: loginLimiter,
		guard:        NewGuard(store, options.SessionSecret, options.CookieDomain, apiLimiter, now),
	}
}

// AdminMiddleware 暴露与后台路由一致的管理员会话和 CSRF 校验，供内容域复用。
func (h *Handler) AdminMiddleware() []gin.HandlerFunc {
	return []gin.HandlerFunc{h.guard.RequireAdmin(), RequireCSRF(AudienceAdmin, h.now)}
}

// WebMiddleware 暴露用户会话和双提交 CSRF 校验，供项目与上传路由复用。
func (h *Handler) WebMiddleware() []gin.HandlerFunc {
	return []gin.HandlerFunc{h.guard.RequireWeb(), RequireCSRF(AudienceWeb, h.now)}
}

// OptionalWebUser 只读解析 Web 登录态；公开页面未登录或会话失效时按游客处理，不写响应。
func (h *Handler) OptionalWebUser(c *gin.Context) *User {
	if h.store == nil || h.options.SessionSecret == "" {
		return nil
	}
	payload := readAudienceSession(c, h.options.SessionSecret, AudienceWeb, h.now())
	if payload == nil {
		return nil
	}
	user, err := h.store.FindUserByID(c.Request.Context(), payload.Sub)
	if err != nil {
		log.Printf("[snap3d-api] optional session lookup failed: %v", err)
		return nil
	}
	if user == nil || !user.IsActive {
		return nil
	}
	return user
}

func (h *Handler) Register(engine *gin.Engine) {
	engine.POST("/v1/auth/register", h.register)
	engine.POST("/v1/auth/login", h.login)
	engine.GET("/v1/auth/session", h.session)
	engine.POST("/v1/auth/logout", h.logout)
	engine.PATCH("/v1/auth/profile", h.guard.RequireWeb(), RequireCSRF(AudienceWeb, h.now), h.updateProfile)
	engine.POST("/v1/auth/password", h.guard.RequireWeb(), RequireCSRF(AudienceWeb, h.now), h.changePassword)

	admin := engine.Group("/v1/admin", h.guard.RequireAdmin(), RequireCSRF(AudienceAdmin, h.now))
	admin.GET("/users", RequirePermission("users:read", h.now), h.listUsers)
	admin.POST("/users", RequirePermission("users:write", h.now), h.createUser)
	admin.PATCH("/users/:id", RequirePermission("users:write", h.now), h.updateUser)
	admin.PUT("/users/:id/password", RequirePermission("users:write", h.now), h.resetUserPassword)
	admin.GET("/roles", RequirePermission("roles:read", h.now), h.listRoles)
	admin.PATCH("/roles/:code", RequirePermission("roles:write", h.now), h.updateRole)
	admin.GET("/audit-logs", RequirePermission("settings:read", h.now), h.listAuditLogs)
	admin.GET("/languages", RequirePermission("settings:read", h.now), h.listLanguages)
	admin.POST("/languages", RequirePermission("settings:write", h.now), h.createLanguage)
	admin.PATCH("/languages/:code", RequirePermission("settings:write", h.now), h.updateLanguage)
	admin.POST("/languages/:code/default", RequirePermission("settings:write", h.now), h.setDefaultLanguage)
	admin.DELETE("/languages/:code", RequirePermission("settings:write", h.now), h.deleteLanguage)

	// Node 只挂 Session、不额外要求 CSRF，兼容迁移时保持原样。
	apiKeys := engine.Group("/v1/api-keys", h.guard.RequireWeb())
	for _, path := range []string{"", "/"} {
		apiKeys.GET(path, h.listApiKeys)
		apiKeys.POST(path, h.createApiKey)
	}
	apiKeys.DELETE("/:id", h.revokeApiKey)
}

func (h *Handler) allowedOrigin(c *gin.Context) bool {
	origin := strings.TrimRight(c.GetHeader("Origin"), "/")
	return origin == "" || origin == h.options.AdminOrigin || origin == h.options.WebOrigin
}

func (h *Handler) resolveAudience(c *gin.Context) string {
	origin := strings.TrimRight(c.GetHeader("Origin"), "/")
	if origin == h.options.WebOrigin {
		return AudienceWeb
	}
	return AudienceAdmin
}

func (h *Handler) audit(c *gin.Context, entry AuditEntry) {
	if h.store == nil {
		log.Printf("[snap3d-api] failed to write audit log: auth store is not configured")
		return
	}
	if entry.IP == nil {
		ip := readClientIP(c)
		entry.IP = &ip
	}
	if entry.UserAgent == nil {
		if agent := c.GetHeader("User-Agent"); agent != "" {
			entry.UserAgent = &agent
		}
	}
	if entry.RequestID == nil {
		if requestID := c.GetString(middleware.RequestIDKey); requestID != "" {
			entry.RequestID = &requestID
		}
	}
	if err := h.store.WriteAudit(c.Request.Context(), entry); err != nil {
		log.Printf("[snap3d-api] failed to write audit log: %v", err)
	}
}

func pointer(value string) *string { return &value }

func (h *Handler) register(c *gin.Context) {
	if !h.allowedOrigin(c) {
		forbiddenJSON(c, h.now)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseRegister(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	if h.options.SessionSecret == "" {
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "服务端会话密钥未配置", nil)
		return
	}

	existing, err := h.store.FindUserByEmail(c.Request.Context(), input.Email)
	if err != nil {
		log.Printf("[snap3d-api] register failed: %v", err)
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "注册失败，请稍后重试", nil)
		return
	}
	if existing != nil {
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "该邮箱已注册", map[string]string{"email": "该邮箱已注册"})
		return
	}

	username := h.resolveUniqueUsername(c, input.Email)
	passwordHash, err := HashPassword(input.Password)
	if err != nil {
		log.Printf("[snap3d-api] register failed: %v", err)
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "注册失败，请稍后重试", nil)
		return
	}
	displayName := input.DisplayName
	if !input.HasDisplayName {
		displayName = emailLocalPart(input.Email, 80)
	}
	locale := input.PreferredLocale
	if !input.HasPreferred {
		locale = response.ResolveLocale(c.GetHeader("Accept-Language"))
	}

	account, err := h.store.CreateUser(c.Request.Context(), CreateUserInput{
		Email:           input.Email,
		Username:        username,
		DisplayName:     displayName,
		PasswordHash:    passwordHash,
		RoleCode:        "user",
		PreferredLocale: locale,
		IsActive:        true,
	})
	if err != nil {
		log.Printf("[snap3d-api] register failed: %v", err)
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "注册失败，请稍后重试", nil)
		return
	}

	if err := h.store.TouchLastLogin(c.Request.Context(), account.ID); err != nil {
		log.Printf("[snap3d-api] failed to touch last login: %v", err)
	}

	token := CreateSessionToken(SessionPayload{
		Sub:   account.ID,
		Email: account.Email,
		Aud:   AudienceWeb,
		Exp:   h.now().Add(SessionTTLSeconds * time.Second).UnixMilli(),
	}, h.options.SessionSecret)
	SetSessionCookies(c, AudienceWeb, token, NewCSRFToken(), CookieOptions{
		Domain: h.options.CookieDomain,
		Secure: h.options.SecureCookies,
	})
	h.audit(c, AuditEntry{
		ActorID:    pointer(account.ID),
		ActorEmail: pointer(account.Email),
		Action:     auditRegister,
		Metadata:   map[string]any{"username": account.Username},
	})

	c.Header("Cache-Control", "no-store")
	successJSON(c, h.now, http.StatusCreated, SessionView{User: ToSessionUser(*account), Audience: AudienceWeb})
}

func (h *Handler) login(c *gin.Context) {
	if !h.allowedOrigin(c) {
		forbiddenJSON(c, h.now)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseLogin(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	if h.options.SessionSecret == "" {
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "服务端会话密钥未配置", nil)
		return
	}

	ip := readClientIP(c)
	decision := h.loginLimiter.Consume(ip)
	if !decision.Allowed {
		c.Header("Retry-After", itoa(decision.RetryAfterSeconds))
		failJSON(c, h.now, response.CodeRateLimited, http.StatusTooManyRequests, "", nil)
		return
	}

	audience := h.resolveAudience(c)
	account, err := h.store.FindUserForLogin(c.Request.Context(), input.Identifier)
	if err != nil {
		log.Printf("[snap3d-api] login lookup failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}

	matches := account != nil && VerifyPassword(input.Password, account.PasswordHash)
	if !matches || !account.IsActive {
		var actorID, actorEmail *string
		if account != nil {
			actorID = pointer(account.ID)
			actorEmail = pointer(account.Email)
		}
		h.audit(c, AuditEntry{
			ActorID:    actorID,
			ActorEmail: actorEmail,
			Action:     auditLoginFailed,
			IP:         &ip,
			Metadata:   map[string]any{"identifier": input.Identifier, "reason": "invalid_credentials"},
		})
		failJSON(c, h.now, response.CodeUnauthorized, http.StatusUnauthorized, "邮箱或密码错误", nil)
		return
	}

	h.loginLimiter.Reset(ip)
	if err := h.store.TouchLastLogin(c.Request.Context(), account.ID); err != nil {
		log.Printf("[snap3d-api] failed to touch last login: %v", err)
	}

	ttl := SessionTTLSeconds
	if input.Remember {
		ttl = RememberSessionTTLSeconds
	}
	token := CreateSessionToken(SessionPayload{
		Sub:   account.ID,
		Email: account.Email,
		Aud:   audience,
		Exp:   h.now().Add(time.Duration(ttl) * time.Second).UnixMilli(),
	}, h.options.SessionSecret)
	SetSessionCookies(c, audience, token, NewCSRFToken(), CookieOptions{
		Domain: h.options.CookieDomain,
		Secure: h.options.SecureCookies,
		MaxAge: ttl,
	})

	h.audit(c, AuditEntry{
		ActorID:    pointer(account.ID),
		ActorEmail: pointer(account.Email),
		Action:     auditLogin,
		IP:         &ip,
		Metadata:   map[string]any{"audience": audience},
	})

	c.Header("Cache-Control", "no-store")
	successJSON(c, h.now, http.StatusOK, SessionView{User: ToSessionUser(account.User), Audience: audience})
}

func (h *Handler) session(c *gin.Context) {
	requested := c.Query("audience")
	var ok bool
	switch requested {
	case AudienceAdmin:
		ok = h.guard.authorize(c, AudienceAdmin)
	case AudienceWeb:
		ok = h.guard.authorize(c, AudienceWeb)
	default:
		ok = h.guard.authorizeAny(c)
	}
	if !ok {
		c.Abort()
		return
	}
	user, exists := CurrentUser(c)
	if !exists {
		unauthenticatedJSON(c, h.now)
		return
	}
	c.Header("Cache-Control", "no-store")
	successJSON(c, h.now, http.StatusOK, SessionView{User: ToSessionUser(user), Audience: CurrentAudience(c)})
}

func (h *Handler) logout(c *gin.Context) {
	if h.options.SessionSecret == "" {
		failJSON(c, h.now, response.CodeInternalError, http.StatusInternalServerError, "服务端会话密钥未配置", nil)
		return
	}
	type activeSession struct {
		audience string
		payload  *SessionPayload
	}
	active := make([]activeSession, 0, 2)
	for _, audience := range []string{AudienceAdmin, AudienceWeb} {
		if payload := readAudienceSession(c, h.options.SessionSecret, audience, h.now()); payload != nil {
			active = append(active, activeSession{audience: audience, payload: payload})
		}
	}
	if len(active) == 0 {
		unauthenticatedJSON(c, h.now)
		return
	}
	csrfOK := false
	for _, item := range active {
		if csrfMatches(c, item.audience) {
			csrfOK = true
			break
		}
	}
	if !csrfOK {
		forbiddenJSON(c, h.now)
		return
	}

	audiences := make([]string, 0, len(active))
	for _, item := range active {
		ClearSessionCookies(c, item.audience, h.options.CookieDomain)
		audiences = append(audiences, item.audience)
	}
	primary := active[0]
	h.audit(c, AuditEntry{
		ActorID:    pointer(primary.payload.Sub),
		ActorEmail: pointer(primary.payload.Email),
		Action:     auditLogout,
		Metadata:   map[string]any{"audience": strings.Join(audiences, ",")},
	})
	successJSON(c, h.now, http.StatusOK, nil)
}

func (h *Handler) updateProfile(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseUpdateProfile(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	current, ok := CurrentUser(c)
	if !ok {
		unauthenticatedJSON(c, h.now)
		return
	}
	updated, err := h.store.UpdateUser(c.Request.Context(), current.ID, UserPatch{
		DisplayName:     input.DisplayName,
		AvatarURL:       input.AvatarURL,
		AvatarURLSet:    input.AvatarURLSet,
		PreferredLocale: input.PreferredLocale,
	})
	if err != nil {
		log.Printf("[snap3d-api] update profile failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if updated == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}
	fields := make([]string, 0, 3)
	for _, key := range []string{"displayName", "avatarUrl", "preferredLocale"} {
		if _, ok := object[key]; ok {
			fields = append(fields, key)
		}
	}
	h.audit(c, AuditEntry{
		ActorID:    pointer(updated.ID),
		ActorEmail: pointer(updated.Email),
		Action:     auditProfileUpdate,
		Metadata:   map[string]any{"fields": fields},
	})
	successJSON(c, h.now, http.StatusOK, SessionView{User: ToSessionUser(*updated), Audience: AudienceWeb})
}

func (h *Handler) changePassword(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseChangePassword(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	current, ok := CurrentUser(c)
	if !ok {
		unauthenticatedJSON(c, h.now)
		return
	}
	account, err := h.store.FindUserForLogin(c.Request.Context(), current.Email)
	if err != nil {
		log.Printf("[snap3d-api] password lookup failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if account == nil || !VerifyPassword(input.CurrentPassword, account.PasswordHash) {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "当前密码不正确", map[string]string{"currentPassword": "当前密码不正确"})
		return
	}
	hash, err := HashPassword(input.NewPassword)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	if err := h.store.UpdatePassword(c.Request.Context(), account.ID, hash); err != nil {
		log.Printf("[snap3d-api] password update failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	h.audit(c, AuditEntry{
		ActorID:    pointer(account.ID),
		ActorEmail: pointer(account.Email),
		Action:     auditPasswordChange,
	})
	successJSON(c, h.now, http.StatusOK, nil)
}

// —— 用户名生成 ——

func emailLocalPart(email string, maximum int) string {
	local := strings.SplitN(email, "@", 2)[0]
	if len(local) > maximum {
		local = local[:maximum]
	}
	return local
}

func usernameBaseFromEmail(email string) string {
	local := strings.ToLower(emailLocalPart(email, 320))
	var builder strings.Builder
	for _, r := range local {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '.', r == '_', r == '-':
			builder.WriteRune(r)
		default:
			builder.WriteByte('-')
		}
	}
	trimmed := strings.TrimLeft(builder.String(), "0123456789.-_")
	if len(trimmed) > 50 {
		trimmed = trimmed[:50]
	}
	if len(trimmed) >= 3 {
		return trimmed
	}
	if trimmed == "" {
		trimmed = "user"
	}
	return "snap3d-" + trimmed
}

func (h *Handler) resolveUniqueUsername(c *gin.Context, email string) string {
	base := usernameBaseFromEmail(email)
	for index := 1; index <= 50; index++ {
		candidate := base
		if index > 1 {
			prefix := base
			if len(prefix) > 60 {
				prefix = prefix[:60]
			}
			candidate = prefix + "-" + itoa(index)
		}
		existing, err := h.store.FindUserByUsername(c.Request.Context(), candidate)
		if err != nil {
			log.Printf("[snap3d-api] username lookup failed: %v", err)
			break
		}
		if existing == nil {
			return candidate
		}
	}
	suffix := time.Now().UnixMilli()
	base36 := strings.ToLower(strings.TrimSpace(formatBase36(suffix)))
	prefix := base
	if len(prefix) > 48 {
		prefix = prefix[:48]
	}
	return prefix + "-" + base36
}

func formatBase36(value int64) string {
	if value == 0 {
		return "0"
	}
	digits := "0123456789abcdefghijklmnopqrstuvwxyz"
	result := make([]byte, 0, 12)
	for value > 0 {
		result = append([]byte{digits[value%36]}, result...)
		value /= 36
	}
	return string(result)
}
