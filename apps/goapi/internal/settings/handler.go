package settings

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
	"github.com/whoitao/snap3d/apps/goapi/internal/server/middleware"
)

type Options struct {
	Store           Store
	AuditStore      auth.Store
	Now             func() time.Time
	AdminMiddleware []gin.HandlerFunc
}

type Handler struct {
	store           Store
	auditStore      auth.Store
	now             func() time.Time
	adminMiddleware []gin.HandlerFunc
}

func NewHandler(options Options) *Handler {
	now := options.Now
	if now == nil {
		now = time.Now
	}
	return &Handler{
		store:           options.Store,
		auditStore:      options.AuditStore,
		now:             now,
		adminMiddleware: options.AdminMiddleware,
	}
}

type bodyError struct {
	Message string
	Fields  map[string]string
}

func newBodyError(message string, fields map[string]string) *bodyError {
	return &bodyError{Message: message, Fields: fields}
}

func fieldError(field, message string) *bodyError {
	return newBodyError(field+": "+message, map[string]string{field: message})
}

func (h *Handler) success(c *gin.Context, status int, data any) {
	c.JSON(status, response.OKAt(data, h.now()))
}

func (h *Handler) fail(c *gin.Context, status, code int, message string, fields map[string]string) {
	if message == "" {
		c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), nil, h.now()))
		return
	}
	var data *response.FailureData
	if fields != nil {
		data = &response.FailureData{Fields: fields}
	}
	c.JSON(status, response.FailAt(code, message, data, h.now()))
}

func (h *Handler) internal(c *gin.Context, err error) {
	if err != nil {
		log.Printf("[snap3d-api] site settings request failed: %v", err)
	}
	h.fail(c, http.StatusInternalServerError, response.CodeInternalError, "", nil)
}

func pointer(value string) *string { return &value }

func (h *Handler) audit(c *gin.Context, metadata map[string]any) {
	if h.auditStore == nil {
		return
	}
	user, _ := auth.CurrentUser(c)
	ip := c.ClientIP()
	agent := c.GetHeader("User-Agent")
	requestID := c.GetString(middleware.RequestIDKey)
	entry := auth.AuditEntry{
		ActorID:    pointer(user.ID),
		ActorEmail: pointer(user.Email),
		Action:     AuditAction,
		TargetType: pointer("site_settings"),
		TargetID:   pointer(SingletonID),
		IP:         &ip,
		UserAgent:  &agent,
		RequestID:  &requestID,
		Metadata:   metadata,
	}
	if err := h.auditStore.WriteAudit(c.Request.Context(), entry); err != nil {
		log.Printf("[snap3d-api] failed to write site settings audit log: %v", err)
	}
}

func readUpdate(c *gin.Context) (Values, *bodyError) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil || len(strings.TrimSpace(string(body))) == 0 {
		return Values{}, newBodyError("请求体必须是合法 JSON", nil)
	}
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return Values{}, newBodyError("请求体必须是合法 JSON", nil)
	}
	object, ok := value.(map[string]any)
	if !ok {
		return Values{}, newBodyError("请求体必须是合法 JSON", nil)
	}

	allowed := map[string]struct{}{
		"maintenanceEnabled":   {},
		"maintenanceMessageZh": {},
		"maintenanceMessageEn": {},
	}
	var unknown []string
	for key := range object {
		if _, ok := allowed[key]; !ok {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) > 0 {
		sort.Strings(unknown)
		quoted := make([]string, len(unknown))
		for i, key := range unknown {
			quoted[i] = strconv.Quote(key)
		}
		if len(quoted) == 1 {
			return Values{}, newBodyError("Unrecognized key: "+quoted[0], nil)
		}
		return Values{}, newBodyError("Unrecognized keys: "+strings.Join(quoted, ", "), nil)
	}

	enabledValue, exists := object["maintenanceEnabled"]
	if !exists {
		return Values{}, fieldError("maintenanceEnabled", "Invalid input: expected boolean, received undefined")
	}
	enabled, ok := enabledValue.(bool)
	if !ok {
		return Values{}, fieldError("maintenanceEnabled", "Invalid input: expected boolean")
	}

	values := Values{MaintenanceEnabled: enabled}
	for _, field := range []struct {
		key    string
		target **string
	}{
		{key: "maintenanceMessageZh", target: &values.MaintenanceMessageZh},
		{key: "maintenanceMessageEn", target: &values.MaintenanceMessageEn},
	} {
		raw, exists := object[field.key]
		if !exists || raw == nil {
			continue
		}
		text, ok := raw.(string)
		if !ok {
			return Values{}, fieldError(field.key, "Invalid input: expected string")
		}
		trimmed := strings.TrimSpace(text)
		if trimmed == "" {
			continue
		}
		if utf8.RuneCountInString(trimmed) > MaxMessageLength {
			return Values{}, fieldError(field.key, "最多 500 字")
		}
		*field.target = &trimmed
	}
	return values, nil
}

func (h *Handler) requireStore(c *gin.Context) bool {
	if h.store != nil {
		return true
	}
	h.internal(c, errStoreUnavailable)
	return false
}

func (h *Handler) getPublic(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if !h.requireStore(c) {
		return
	}
	item, err := h.store.Get(c.Request.Context())
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, item.Values)
}

func (h *Handler) getAdmin(c *gin.Context) {
	if !h.requireStore(c) {
		return
	}
	item, err := h.store.Get(c.Request.Context())
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, item)
}

func (h *Handler) updateAdmin(c *gin.Context) {
	if !h.requireStore(c) {
		return
	}
	values, bodyErr := readUpdate(c)
	if bodyErr != nil {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, bodyErr.Message, bodyErr.Fields)
		return
	}
	user, _ := auth.CurrentUser(c)
	item, err := h.store.Update(c.Request.Context(), values, user.Email)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, map[string]any{
		"maintenanceEnabled": item.MaintenanceEnabled,
		"hasMessageZh":       item.MaintenanceMessageZh != nil,
		"hasMessageEn":       item.MaintenanceMessageEn != nil,
	})
	h.success(c, http.StatusOK, item)
}

func (h *Handler) Register(engine *gin.Engine) {
	engine.GET("/v1/site-settings", h.getPublic)

	admin := engine.Group("/v1/admin", h.adminMiddleware...)
	admin.GET("/site-settings", auth.RequirePermission(PermissionRead, h.now), h.getAdmin)
	admin.PUT("/site-settings", auth.RequirePermission(PermissionWrite, h.now), h.updateAdmin)
}
