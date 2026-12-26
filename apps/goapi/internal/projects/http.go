package projects

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"regexp"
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

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

type BodyError struct {
	Message string
	Fields  map[string]string
}

func bodyError(message string, fields map[string]string) *BodyError {
	return &BodyError{Message: message, Fields: fields}
}

func fieldError(field, message string) *BodyError {
	return bodyError(message, map[string]string{field: message})
}

type Pagination struct {
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	Total      int `json:"total"`
	TotalPages int `json:"totalPages"`
}

func pagination(page, limit, total int) Pagination {
	pages := 0
	if total > 0 {
		pages = (total + limit - 1) / limit
	}
	return Pagination{Page: page, Limit: limit, Total: total, TotalPages: pages}
}

func readObject(c *gin.Context) (map[string]json.RawMessage, *BodyError) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil || len(strings.TrimSpace(string(body))) == 0 {
		return nil, bodyError("请求体必须是合法 JSON", nil)
	}
	var object map[string]json.RawMessage
	if json.Unmarshal(body, &object) != nil || object == nil || string(body) == "null" {
		return nil, bodyError("请求体必须是合法 JSON", nil)
	}
	return object, nil
}

func rejectUnknown(object map[string]json.RawMessage, allowed ...string) *BodyError {
	set := make(map[string]bool, len(allowed))
	for _, key := range allowed {
		set[key] = true
	}
	unknown := make([]string, 0)
	for key := range object {
		if !set[key] {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) == 0 {
		return nil
	}
	sort.Strings(unknown)
	quoted := make([]string, len(unknown))
	for index, key := range unknown {
		quoted[index] = `"` + key + `"`
	}
	return bodyError("Unrecognized key(s) in object: "+strings.Join(quoted, ", "), nil)
}

func readString(object map[string]json.RawMessage, key string, max int, required bool, emptyMessage string) (string, bool, *BodyError) {
	raw, exists := object[key]
	if !exists {
		if required {
			return "", false, fieldError(key, "Invalid input: expected string, received undefined")
		}
		return "", false, nil
	}
	var value string
	if json.Unmarshal(raw, &value) != nil {
		return "", true, fieldError(key, "Invalid input: expected string")
	}
	if key == "name" || key == "description" || key == "q" || key == "category" || key == "thumbnailUrl" || key == "expiresAt" || key == "key" || key == "license" || key == "licenseUrl" || key == "vendor" {
		value = strings.TrimSpace(value)
	}
	if utf8.RuneCountInString(value) > max {
		return "", true, fieldError(key, fmt.Sprintf("Too big: expected string to have <=%d characters", max))
	}
	if value == "" && (required || emptyMessage != "") {
		if emptyMessage == "" {
			emptyMessage = "Invalid input"
		}
		return "", true, fieldError(key, emptyMessage)
	}
	return value, true, nil
}

func readNullableString(object map[string]json.RawMessage, key string, max int) (*string, bool, *BodyError) {
	raw, exists := object[key]
	if !exists {
		return nil, false, nil
	}
	if string(raw) == "null" {
		return nil, true, nil
	}
	value, _, err := readString(object, key, max, false, "")
	if err != nil {
		return nil, true, err
	}
	return &value, true, nil
}

func readBool(object map[string]json.RawMessage, key string, fallback bool) (bool, bool, *BodyError) {
	raw, exists := object[key]
	if !exists {
		return fallback, false, nil
	}
	var value bool
	if json.Unmarshal(raw, &value) != nil {
		return false, true, fieldError(key, "Invalid input: expected boolean")
	}
	return value, true, nil
}

func readInt(object map[string]json.RawMessage, key string, min, max int) (int, bool, *BodyError) {
	raw, exists := object[key]
	if !exists {
		return 0, false, nil
	}
	var value int
	if json.Unmarshal(raw, &value) != nil || value < min || value > max {
		return 0, true, fieldError(key, "Invalid integer")
	}
	return value, true, nil
}

func readScene(object map[string]json.RawMessage, key string, required bool) (json.RawMessage, bool, *BodyError) {
	raw, exists := object[key]
	if !exists {
		if required {
			return nil, false, fieldError(key, "Invalid input: expected object, received undefined")
		}
		return nil, false, nil
	}
	var value map[string]any
	if json.Unmarshal(raw, &value) != nil || value == nil {
		return nil, true, fieldError(key, "Invalid input: expected object")
	}
	return raw, true, nil
}

func parsePage(values map[string][]string, allowed ...string) (int, int, *BodyError) {
	keys := map[string]bool{"page": true, "limit": true}
	for _, key := range allowed {
		keys[key] = true
	}
	for key := range values {
		if !keys[key] {
			return 0, 0, bodyError(`Unrecognized key: "`+key+`"`, nil)
		}
	}
	page, limit := 1, 20
	read := func(key string, target *int, maximum int) *BodyError {
		raw := ""
		if list := values[key]; len(list) > 0 {
			raw = list[0]
		}
		if raw == "" {
			return nil
		}
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > maximum {
			return fieldError(key, "Invalid input")
		}
		*target = value
		return nil
	}
	if err := read("page", &page, int(^uint(0)>>1)); err != nil {
		return 0, 0, err
	}
	if err := read("limit", &limit, 100); err != nil {
		return 0, 0, err
	}
	return page, limit, nil
}

func queryText(values map[string][]string, key string, max int) (string, *BodyError) {
	value := ""
	if list := values[key]; len(list) > 0 {
		value = strings.TrimSpace(list[0])
	}
	if utf8.RuneCountInString(value) > max {
		return "", fieldError(key, fmt.Sprintf("Too big: expected string to have <=%d characters", max))
	}
	return value, nil
}

func enumValue(value string, allowed ...string) bool {
	for _, candidate := range allowed {
		if value == candidate {
			return true
		}
	}
	return false
}

func readIfMatch(c *gin.Context) (int, bool) {
	raw := strings.TrimSpace(strings.ReplaceAll(strings.TrimPrefix(c.GetHeader("If-Match"), "W/"), `"`, ""))
	value, err := strconv.Atoi(raw)
	return value, err == nil && value > 0
}

func normalizeCoverPath(value string) (string, bool) {
	path := strings.TrimSpace(strings.SplitN(value, "?", 2)[0])
	return path, strings.HasPrefix(path, "covers/") && !strings.Contains(path, "..")
}

type AuditStore interface {
	WriteAudit(ctx context.Context, entry auth.AuditEntry) error
}

func writeAudit(c *gin.Context, store AuditStore, action, targetType, targetID string, metadata any) {
	if store == nil {
		return
	}
	user, _ := auth.CurrentUser(c)
	ip := c.ClientIP()
	agent := c.GetHeader("User-Agent")
	requestID := c.GetString(middleware.RequestIDKey)
	entry := auth.AuditEntry{ActorID: &user.ID, ActorEmail: &user.Email, Action: action, TargetType: &targetType, TargetID: &targetID, IP: &ip, UserAgent: &agent, RequestID: &requestID, Metadata: metadata}
	if err := store.WriteAudit(c.Request.Context(), entry); err != nil {
		log.Printf("[snap3d-api] failed to write project audit log: %v", err)
	}
}

func success(c *gin.Context, now func() time.Time, status int, data any) {
	c.JSON(status, response.OKAt(data, now()))
}

func fail(c *gin.Context, now func() time.Time, status, code int, message string, fields map[string]string, budget any) {
	var data *response.FailureData
	if fields != nil || budget != nil {
		data = &response.FailureData{Fields: fields, Budget: budget}
	}
	if message == "" {
		c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), data, now()))
		return
	}
	c.JSON(status, response.FailAt(code, message, data, now()))
}

func internal(c *gin.Context, now func() time.Time, err error) {
	internalWithMessage(c, now, err, "")
}

func internalWithMessage(c *gin.Context, now func() time.Time, err error, message string) {
	if err != nil {
		log.Printf("[snap3d-api] project request failed: %v", err)
	}
	fail(c, now, http.StatusInternalServerError, response.CodeInternalError, message, nil, nil)
}
