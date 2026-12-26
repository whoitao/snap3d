package auth

import (
	"encoding/json"
	"io"
	"math"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

var emailPattern = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

var usernamePattern = regexp.MustCompile(`^[a-zA-Z0-9._-]+$`)

var roleCodePattern = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

var languageCodePattern = regexp.MustCompile(`^[a-z]{2}(-[A-Z]{2})?$`)

var avatarURLPrefix = regexp.MustCompile(`(?i)^https?://`)

// BodyError 复刻 readJson 的首条错误与字段级错误。
type BodyError struct {
	Message string
	Fields  map[string]string
}

func (e *BodyError) Error() string { return e.Message }

func newBodyError(message string, fields map[string]string) *BodyError {
	return &BodyError{Message: message, Fields: fields}
}

func fieldError(field, message string) *BodyError {
	return newBodyError(field+": "+message, map[string]string{field: message})
}

func readJSONObject(c *gin.Context) (map[string]any, *BodyError) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	if len(strings.TrimSpace(string(body))) == 0 {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	object, ok := value.(map[string]any)
	if !ok {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	return object, nil
}

func rejectUnknownKeys(object map[string]any, allowed ...string) *BodyError {
	set := make(map[string]struct{}, len(allowed))
	for _, key := range allowed {
		set[key] = struct{}{}
	}
	var unknown []string
	for key := range object {
		if _, ok := set[key]; !ok {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) == 0 {
		return nil
	}
	sort.Strings(unknown)
	quoted := make([]string, len(unknown))
	for i, key := range unknown {
		quoted[i] = strconv.Quote(key)
	}
	if len(quoted) == 1 {
		return newBodyError("Unrecognized key: "+quoted[0], nil)
	}
	return newBodyError("Unrecognized keys: "+strings.Join(quoted, ", "), nil)
}

func stringValue(object map[string]any, key string) (string, bool) {
	value, ok := object[key]
	if !ok {
		return "", false
	}
	text, ok := value.(string)
	return text, ok
}

func boolValue(object map[string]any, key string) (bool, bool) {
	value, ok := object[key]
	if !ok {
		return false, false
	}
	flag, ok := value.(bool)
	return flag, ok
}

func intValue(object map[string]any, key string) (int, bool) {
	value, ok := object[key]
	if !ok {
		return 0, false
	}
	number, ok := value.(json.Number)
	if !ok {
		return 0, false
	}
	parsed, err := number.Int64()
	if err != nil {
		return 0, false
	}
	return int(parsed), true
}

func jsonLength(value string) int {
	return utf8.RuneCountInString(value)
}

type loginInput struct {
	Identifier string
	Password   string
	Remember   bool
}

func parseLogin(object map[string]any) (loginInput, *BodyError) {
	var input loginInput
	if err := rejectUnknownKeys(object, "identifier", "password", "remember"); err != nil {
		return input, err
	}
	identifier, ok := stringValue(object, "identifier")
	identifier = strings.TrimSpace(identifier)
	if !ok || jsonLength(identifier) < 3 {
		return input, fieldError("identifier", "请输入邮箱或用户名")
	}
	if jsonLength(identifier) > 320 {
		return input, fieldError("identifier", "Too big: expected string to have <=320 characters")
	}
	password, ok := stringValue(object, "password")
	if !ok || password == "" {
		return input, fieldError("password", "密码不能为空")
	}
	if len(password) > 200 {
		return input, fieldError("password", "Too big: expected string to have <=200 characters")
	}
	if remember, ok := boolValue(object, "remember"); ok {
		input.Remember = remember
	}
	input.Identifier = identifier
	input.Password = password
	return input, nil
}

type registerInput struct {
	Email           string
	Password        string
	DisplayName     string
	HasDisplayName  bool
	PreferredLocale string
	HasPreferred    bool
}

func parseRegister(object map[string]any) (registerInput, *BodyError) {
	var input registerInput
	if err := rejectUnknownKeys(object, "email", "password", "displayName", "preferredLocale"); err != nil {
		return input, err
	}
	email, ok := stringValue(object, "email")
	email = strings.TrimSpace(email)
	if !ok || jsonLength(email) == 0 || jsonLength(email) > 320 || !emailPattern.MatchString(email) {
		return input, fieldError("email", "邮箱格式不正确")
	}
	password, ok := stringValue(object, "password")
	if !ok {
		return input, fieldError("password", "密码至少 8 个字符")
	}
	if message := ValidatePassword(password); message != "" {
		return input, fieldError("password", message)
	}
	if displayName, ok := stringValue(object, "displayName"); ok {
		displayName = strings.TrimSpace(displayName)
		if displayName == "" {
			return input, fieldError("displayName", "显示名不能为空")
		}
		if jsonLength(displayName) > 80 {
			return input, fieldError("displayName", "Too big: expected string to have <=80 characters")
		}
		input.DisplayName = displayName
		input.HasDisplayName = true
	}
	if locale, ok := stringValue(object, "preferredLocale"); ok {
		locale = strings.TrimSpace(locale)
		if jsonLength(locale) < 2 || jsonLength(locale) > 15 {
			return input, fieldError("preferredLocale", "Too small: expected string to have >=2 characters")
		}
		input.PreferredLocale = locale
		input.HasPreferred = true
	}
	input.Email = strings.ToLower(email)
	input.Password = password
	return input, nil
}

type updateProfileInput struct {
	DisplayName     *string
	AvatarURL       *string
	AvatarURLSet    bool
	PreferredLocale *string
	FieldCount      int
}

func parseUpdateProfile(object map[string]any) (updateProfileInput, *BodyError) {
	var input updateProfileInput
	if err := rejectUnknownKeys(object, "displayName", "avatarUrl", "preferredLocale"); err != nil {
		return input, err
	}
	if displayName, ok := stringValue(object, "displayName"); ok {
		displayName = strings.TrimSpace(displayName)
		if displayName == "" {
			return input, fieldError("displayName", "显示名不能为空")
		}
		if jsonLength(displayName) > 80 {
			return input, fieldError("displayName", "Too big: expected string to have <=80 characters")
		}
		input.DisplayName = &displayName
	}
	if value, ok := object["avatarUrl"]; ok {
		input.AvatarURLSet = true
		if value != nil {
			avatar, ok := value.(string)
			if !ok {
				return input, fieldError("avatarUrl", "头像地址不合法")
			}
			avatar = strings.TrimSpace(avatar)
			if jsonLength(avatar) > 2048 || !(strings.HasPrefix(avatar, "avatars/") || avatarURLPrefix.MatchString(avatar)) {
				return input, fieldError("avatarUrl", "头像地址不合法")
			}
			input.AvatarURL = &avatar
		}
	}
	if locale, ok := stringValue(object, "preferredLocale"); ok {
		locale = strings.TrimSpace(locale)
		if jsonLength(locale) < 2 || jsonLength(locale) > 15 {
			return input, fieldError("preferredLocale", "Too small: expected string to have >=2 characters")
		}
		input.PreferredLocale = &locale
	}
	input.FieldCount = len(object)
	if input.FieldCount == 0 {
		return input, newBodyError("至少提供一个可更新字段", nil)
	}
	return input, nil
}

type changePasswordInput struct {
	CurrentPassword string
	NewPassword     string
}

func parseChangePassword(object map[string]any) (changePasswordInput, *BodyError) {
	var input changePasswordInput
	if err := rejectUnknownKeys(object, "currentPassword", "newPassword"); err != nil {
		return input, err
	}
	current, ok := stringValue(object, "currentPassword")
	if !ok || current == "" {
		return input, fieldError("currentPassword", "请输入当前密码")
	}
	if len(current) > 200 {
		return input, fieldError("currentPassword", "Too big: expected string to have <=200 characters")
	}
	password, ok := stringValue(object, "newPassword")
	if !ok {
		return input, fieldError("newPassword", "密码至少 8 个字符")
	}
	if message := ValidatePassword(password); message != "" {
		return input, fieldError("newPassword", message)
	}
	input.CurrentPassword = current
	input.NewPassword = password
	return input, nil
}

type createUserInput struct {
	Email           string
	Username        string
	DisplayName     string
	Password        string
	RoleCode        string
	PreferredLocale string
	IsActive        bool
}

func parseCreateUser(object map[string]any) (createUserInput, *BodyError) {
	input := createUserInput{RoleCode: "content_admin", PreferredLocale: "zh-CN", IsActive: true}
	if err := rejectUnknownKeys(object, "email", "username", "displayName", "password", "roleCode", "preferredLocale", "isActive"); err != nil {
		return input, err
	}
	email, ok := stringValue(object, "email")
	email = strings.TrimSpace(email)
	if !ok || jsonLength(email) < 3 || jsonLength(email) > 320 || !emailPattern.MatchString(email) {
		return input, fieldError("email", "邮箱格式不正确")
	}
	username, ok := stringValue(object, "username")
	username = strings.ToLower(strings.TrimSpace(username))
	if !ok || jsonLength(username) < 3 {
		return input, fieldError("username", "用户名至少 3 个字符")
	}
	if jsonLength(username) > 64 || !usernamePattern.MatchString(username) {
		return input, fieldError("username", "用户名只能包含字母、数字、点、下划线与连字符")
	}
	displayName, ok := stringValue(object, "displayName")
	displayName = strings.TrimSpace(displayName)
	if !ok || displayName == "" {
		return input, fieldError("displayName", "显示名不能为空")
	}
	if jsonLength(displayName) > 80 {
		return input, fieldError("displayName", "Too big: expected string to have <=80 characters")
	}
	password, ok := stringValue(object, "password")
	if !ok {
		return input, fieldError("password", "密码至少 8 个字符")
	}
	if message := ValidatePassword(password); message != "" {
		return input, fieldError("password", message)
	}
	if roleCode, ok := stringValue(object, "roleCode"); ok {
		roleCode = strings.TrimSpace(roleCode)
		if jsonLength(roleCode) < 2 || jsonLength(roleCode) > 40 || !roleCodePattern.MatchString(roleCode) {
			return input, fieldError("roleCode", "角色代码只能包含小写字母、数字与下划线")
		}
		input.RoleCode = roleCode
	}
	if locale, ok := stringValue(object, "preferredLocale"); ok {
		locale = strings.TrimSpace(locale)
		if jsonLength(locale) < 2 || jsonLength(locale) > 15 {
			return input, fieldError("preferredLocale", "Too small: expected string to have >=2 characters")
		}
		input.PreferredLocale = locale
	}
	if isActive, ok := boolValue(object, "isActive"); ok {
		input.IsActive = isActive
	}
	input.Email = strings.ToLower(email)
	input.Username = username
	input.DisplayName = displayName
	input.Password = password
	return input, nil
}

type updateUserInput struct {
	Username        *string
	DisplayName     *string
	RoleCode        *string
	PreferredLocale *string
	IsActive        *bool
	FieldCount      int
}

func parseUpdateUser(object map[string]any) (updateUserInput, *BodyError) {
	var input updateUserInput
	if err := rejectUnknownKeys(object, "username", "displayName", "roleCode", "preferredLocale", "isActive"); err != nil {
		return input, err
	}
	if username, ok := stringValue(object, "username"); ok {
		username = strings.ToLower(strings.TrimSpace(username))
		if jsonLength(username) < 3 {
			return input, fieldError("username", "用户名至少 3 个字符")
		}
		if jsonLength(username) > 64 || !usernamePattern.MatchString(username) {
			return input, fieldError("username", "用户名只能包含字母、数字、点、下划线与连字符")
		}
		input.Username = &username
	}
	if displayName, ok := stringValue(object, "displayName"); ok {
		displayName = strings.TrimSpace(displayName)
		if displayName == "" {
			return input, fieldError("displayName", "显示名不能为空")
		}
		if jsonLength(displayName) > 80 {
			return input, fieldError("displayName", "Too big: expected string to have <=80 characters")
		}
		input.DisplayName = &displayName
	}
	if roleCode, ok := stringValue(object, "roleCode"); ok {
		roleCode = strings.TrimSpace(roleCode)
		if jsonLength(roleCode) < 2 || jsonLength(roleCode) > 40 || !roleCodePattern.MatchString(roleCode) {
			return input, fieldError("roleCode", "角色代码只能包含小写字母、数字与下划线")
		}
		input.RoleCode = &roleCode
	}
	if locale, ok := stringValue(object, "preferredLocale"); ok {
		locale = strings.TrimSpace(locale)
		if jsonLength(locale) < 2 || jsonLength(locale) > 15 {
			return input, fieldError("preferredLocale", "Too small: expected string to have >=2 characters")
		}
		input.PreferredLocale = &locale
	}
	if isActive, ok := boolValue(object, "isActive"); ok {
		input.IsActive = &isActive
	}
	input.FieldCount = len(object)
	if input.FieldCount == 0 {
		return input, newBodyError("至少提供一个可更新字段", nil)
	}
	return input, nil
}

type updateRoleInput struct {
	Name           *string
	Description    *string
	DescriptionSet bool
	Permissions    []string
	PermissionsSet bool
	MaxProjects    *int
	MaxProjectsSet bool
	FieldCount     int
}

func parseUpdateRole(object map[string]any) (updateRoleInput, *BodyError) {
	var input updateRoleInput
	if err := rejectUnknownKeys(object, "name", "description", "permissions", "maxProjects"); err != nil {
		return input, err
	}
	if name, ok := stringValue(object, "name"); ok {
		name = strings.TrimSpace(name)
		if name == "" {
			return input, fieldError("name", "Too small: expected string to have >=1 characters")
		}
		if jsonLength(name) > 80 {
			return input, fieldError("name", "Too big: expected string to have <=80 characters")
		}
		input.Name = &name
	}
	if value, ok := object["description"]; ok {
		input.DescriptionSet = true
		if value != nil {
			description, ok := value.(string)
			if !ok || jsonLength(strings.TrimSpace(description)) > 500 {
				return input, fieldError("description", "Too big: expected string to have <=500 characters")
			}
			trimmed := strings.TrimSpace(description)
			input.Description = &trimmed
		}
	}
	if value, ok := object["permissions"]; ok {
		raw, ok := value.([]any)
		if !ok {
			return input, fieldError("permissions", "Invalid input: expected array, received "+typeName(value))
		}
		permissions := make([]string, 0, len(raw))
		for _, item := range raw {
			text, ok := item.(string)
			if !ok || strings.TrimSpace(text) == "" {
				return input, fieldError("permissions", "Too small: expected string to have >=1 characters")
			}
			trimmed := strings.TrimSpace(text)
			if jsonLength(trimmed) > 80 {
				return input, fieldError("permissions", "Too big: expected string to have <=80 characters")
			}
			permissions = append(permissions, trimmed)
		}
		input.Permissions = permissions
		input.PermissionsSet = true
	}
	if value, ok := object["maxProjects"]; ok {
		input.MaxProjectsSet = true
		if value != nil {
			number, ok := value.(json.Number)
			if !ok || !isInteger(number) {
				return input, fieldError("maxProjects", "Invalid input: expected int, received number")
			}
			parsed, err := number.Int64()
			if err != nil || parsed <= 0 || parsed > 100000 {
				return input, fieldError("maxProjects", "Too big: expected number to be <=100000")
			}
			value := int(parsed)
			input.MaxProjects = &value
		}
	}
	input.FieldCount = len(object)
	if input.FieldCount == 0 {
		return input, newBodyError("至少提供一个可更新字段", nil)
	}
	return input, nil
}

func parseCreateLanguage(object map[string]any) (CreateLanguageInput, *BodyError) {
	input := CreateLanguageInput{Direction: "ltr", IsEnabled: true}
	if err := rejectUnknownKeys(object, "code", "nativeName", "direction", "isEnabled", "sortOrder"); err != nil {
		return input, err
	}
	code, ok := stringValue(object, "code")
	code = strings.TrimSpace(code)
	if !ok || jsonLength(code) < 2 {
		return input, fieldError("code", "语言代码至少 2 个字符")
	}
	if jsonLength(code) > 15 {
		return input, fieldError("code", "语言代码最多 15 个字符")
	}
	if !languageCodePattern.MatchString(code) {
		return input, fieldError("code", "语言代码需形如 zh-CN")
	}
	nativeName, ok := stringValue(object, "nativeName")
	nativeName = strings.TrimSpace(nativeName)
	if !ok || nativeName == "" {
		return input, fieldError("nativeName", "名称不能为空")
	}
	if jsonLength(nativeName) > 80 {
		return input, fieldError("nativeName", "Too big: expected string to have <=80 characters")
	}
	if direction, ok := stringValue(object, "direction"); ok {
		if direction != "ltr" && direction != "rtl" {
			return input, fieldError("direction", `Invalid option: expected one of "ltr"|"rtl"`)
		}
		input.Direction = direction
	}
	if isEnabled, ok := boolValue(object, "isEnabled"); ok {
		input.IsEnabled = isEnabled
	}
	if value, ok := object["sortOrder"]; ok {
		number, ok := value.(json.Number)
		if !ok || !isInteger(number) {
			return input, fieldError("sortOrder", "Invalid input: expected int, received number")
		}
		parsed, err := number.Int64()
		if err != nil || parsed < 0 || parsed > 999 {
			return input, fieldError("sortOrder", "Too big: expected number to be <=999")
		}
		input.SortOrder = int(parsed)
	}
	input.Code = code
	input.NativeName = nativeName
	return input, nil
}

func parseUpdateLanguage(object map[string]any) (LanguagePatch, *BodyError) {
	var patch LanguagePatch
	if err := rejectUnknownKeys(object, "nativeName", "direction", "isEnabled", "sortOrder"); err != nil {
		return patch, err
	}
	if nativeName, ok := stringValue(object, "nativeName"); ok {
		nativeName = strings.TrimSpace(nativeName)
		if nativeName == "" {
			return patch, fieldError("nativeName", "名称不能为空")
		}
		if jsonLength(nativeName) > 80 {
			return patch, fieldError("nativeName", "Too big: expected string to have <=80 characters")
		}
		patch.NativeName = &nativeName
	}
	if direction, ok := stringValue(object, "direction"); ok {
		if direction != "ltr" && direction != "rtl" {
			return patch, fieldError("direction", `Invalid option: expected one of "ltr"|"rtl"`)
		}
		patch.Direction = &direction
	}
	if isEnabled, ok := boolValue(object, "isEnabled"); ok {
		patch.IsEnabled = &isEnabled
	}
	if value, ok := object["sortOrder"]; ok {
		number, ok := value.(json.Number)
		if !ok || !isInteger(number) {
			return patch, fieldError("sortOrder", "Invalid input: expected int, received number")
		}
		parsed, err := number.Int64()
		if err != nil || parsed < 0 || parsed > 999 {
			return patch, fieldError("sortOrder", "Too big: expected number to be <=999")
		}
		sortOrder := int(parsed)
		patch.SortOrder = &sortOrder
	}
	return patch, nil
}

type createApiKeyInput struct {
	Name          string
	Prefix        string
	Scopes        []string
	ExpiresInDays *int
}

var validScopes = map[string]struct{}{
	"projects.read":    {},
	"projects.publish": {},
	"assets.read":      {},
}

func parseCreateApiKey(object map[string]any) (createApiKeyInput, *BodyError) {
	var input createApiKeyInput
	if err := rejectUnknownKeys(object, "name", "prefix", "scopes", "expiresInDays"); err != nil {
		return input, err
	}
	name, ok := stringValue(object, "name")
	name = strings.TrimSpace(name)
	if !ok || name == "" {
		return input, fieldError("name", "名称不能为空")
	}
	if jsonLength(name) > 80 {
		return input, fieldError("name", "Too big: expected string to have <=80 characters")
	}
	prefix, ok := stringValue(object, "prefix")
	if !ok || (prefix != "sk_live_" && prefix != "sk_test_") {
		return input, fieldError("prefix", `Invalid option: expected one of "sk_live_"|"sk_test_"`)
	}
	value, ok := object["scopes"]
	if !ok {
		return input, fieldError("scopes", "至少指定一个 scope")
	}
	raw, ok := value.([]any)
	if !ok {
		return input, fieldError("scopes", "Invalid input: expected array, received "+typeName(value))
	}
	scopes := make([]string, 0, len(raw))
	for _, item := range raw {
		scope, ok := item.(string)
		if !ok {
			return input, fieldError("scopes", `Invalid option: expected one of "projects.read"|"projects.publish"|"assets.read"`)
		}
		if _, valid := validScopes[scope]; !valid {
			return input, fieldError("scopes", `Invalid option: expected one of "projects.read"|"projects.publish"|"assets.read"`)
		}
		scopes = append(scopes, scope)
	}
	if len(scopes) == 0 {
		return input, fieldError("scopes", "至少指定一个 scope")
	}
	if len(scopes) > 5 {
		return input, fieldError("scopes", "Too big: expected array to have <=5 items")
	}
	if value, ok := object["expiresInDays"]; ok {
		number, ok := value.(json.Number)
		if !ok || !isInteger(number) {
			return input, fieldError("expiresInDays", "Invalid input: expected int, received number")
		}
		parsed, err := number.Int64()
		if err != nil || parsed < 30 || parsed > 365 {
			return input, fieldError("expiresInDays", "Too small: expected number to be >=30")
		}
		days := int(parsed)
		input.ExpiresInDays = &days
	}
	input.Name = name
	input.Prefix = prefix
	input.Scopes = scopes
	return input, nil
}

func isInteger(number json.Number) bool {
	_, err := number.Int64()
	return err == nil
}

func typeName(value any) string {
	switch value.(type) {
	case nil:
		return "null"
	case string:
		return "string"
	case bool:
		return "boolean"
	case json.Number:
		return "number"
	case []any:
		return "array"
	default:
		return "object"
	}
}

// —— 查询参数 ——

func rejectUnknownQuery(values url.Values, allowed ...string) string {
	set := make(map[string]struct{}, len(allowed))
	for _, key := range allowed {
		set[key] = struct{}{}
	}
	var unknown []string
	for key := range values {
		if _, ok := set[key]; !ok {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) == 0 {
		return ""
	}
	sort.Strings(unknown)
	quoted := make([]string, len(unknown))
	for i, key := range unknown {
		quoted[i] = strconv.Quote(key)
	}
	if len(quoted) == 1 {
		return "Unrecognized key: " + quoted[0]
	}
	return "Unrecognized keys: " + strings.Join(quoted, ", ")
}

func parsePaginationValue(raw string, fallback, maximum int) (int, string) {
	if strings.TrimSpace(raw) == "" {
		return fallback, ""
	}
	value, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil || math.IsNaN(value) {
		return 0, "Invalid input: expected number, received NaN"
	}
	if math.IsInf(value, 0) || value > float64(maximum) {
		return 0, "Too big: expected number to be <=" + strconv.Itoa(maximum)
	}
	if value < 1 {
		return 0, "Too small: expected number to be >=1"
	}
	if math.Trunc(value) != value {
		return 0, "Invalid input: expected int, received number"
	}
	return int(value), ""
}

type userListQuery struct {
	Page   int
	Limit  int
	Q      string
	Role   string
	Status string
}

func parseUserListQuery(values url.Values) (userListQuery, string) {
	query := userListQuery{Page: 1, Limit: 20, Status: "all"}
	if message := rejectUnknownQuery(values, "page", "limit", "q", "role", "status"); message != "" {
		return query, message
	}
	if raw, ok := firstQueryValue(values, "page"); ok {
		page, message := parsePaginationValue(raw, 1, 1<<31-1)
		if message != "" {
			return query, message
		}
		query.Page = page
	}
	if raw, ok := firstQueryValue(values, "limit"); ok {
		limit, message := parsePaginationValue(raw, 20, 100)
		if message != "" {
			return query, message
		}
		query.Limit = limit
	}
	if raw := strings.TrimSpace(values.Get("q")); raw != "" {
		if jsonLength(raw) > 120 {
			return query, "Too big: expected string to have <=120 characters"
		}
		query.Q = raw
	}
	if raw := strings.TrimSpace(values.Get("role")); raw != "" {
		if jsonLength(raw) < 2 || jsonLength(raw) > 40 || !roleCodePattern.MatchString(raw) {
			return query, "角色代码只能包含小写字母、数字与下划线"
		}
		query.Role = raw
	}
	switch values.Get("status") {
	case "", "all":
		query.Status = "all"
	case "active", "inactive":
		query.Status = values.Get("status")
	default:
		return query, `Invalid option: expected one of "all"|"active"|"inactive"`
	}
	return query, ""
}

type auditQuery struct {
	Page    int
	Limit   int
	Action  string
	ActorID string
}

func parseAuditQuery(values url.Values) (auditQuery, string) {
	query := auditQuery{Page: 1, Limit: 20}
	if message := rejectUnknownQuery(values, "page", "limit", "action", "actorId"); message != "" {
		return query, message
	}
	if raw, ok := firstQueryValue(values, "page"); ok {
		page, message := parsePaginationValue(raw, 1, 1<<31-1)
		if message != "" {
			return query, message
		}
		query.Page = page
	}
	if raw, ok := firstQueryValue(values, "limit"); ok {
		limit, message := parsePaginationValue(raw, 20, 100)
		if message != "" {
			return query, message
		}
		query.Limit = limit
	}
	if raw := strings.TrimSpace(values.Get("action")); raw != "" {
		if jsonLength(raw) > 80 {
			return query, "Too big: expected string to have <=80 characters"
		}
		query.Action = raw
	}
	if raw := strings.TrimSpace(values.Get("actorId")); raw != "" {
		if !uuidPattern.MatchString(raw) {
			return query, "Invalid UUID"
		}
		query.ActorID = raw
	}
	return query, ""
}

func firstQueryValue(values url.Values, key string) (string, bool) {
	items, ok := values[key]
	if !ok || len(items) == 0 {
		return "", false
	}
	return items[0], true
}

// —— 时间与分页 ——

func isoTime(value time.Time) string {
	return value.UTC().Format("2006-01-02T15:04:05.000Z")
}

func isoTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	formatted := isoTime(*value)
	return &formatted
}

type Pagination struct {
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	Total      int `json:"total"`
	TotalPages int `json:"totalPages"`
}

func buildPagination(page, limit, total int) Pagination {
	totalPages := 0
	if limit > 0 {
		totalPages = (total + limit - 1) / limit
	}
	return Pagination{Page: page, Limit: limit, Total: total, TotalPages: totalPages}
}

func readClientIP(c *gin.Context) string {
	if forwarded := c.GetHeader("X-Forwarded-For"); forwarded != "" {
		first := strings.TrimSpace(strings.Split(forwarded, ",")[0])
		if first != "" {
			return first
		}
		return "unknown"
	}
	if realIP := c.GetHeader("X-Real-IP"); realIP != "" {
		return realIP
	}
	return "unknown"
}
