package auth

import (
	"context"
	"encoding/json"
)

const (
	AudienceAdmin = "admin"
	AudienceWeb   = "web"

	SessionCookieAdmin = "s3d_admin_session"
	SessionCookieWeb   = "s3d_user_session"
	CSRFCookieAdmin    = "s3d_admin_csrf"
	CSRFCookieWeb      = "s3d_user_csrf"
)

// AdminPermissions 与 packages/shared/src/admin.ts 保持一致；未知权限不予授予。
var AdminPermissions = []string{
	"dashboard:read",
	"project_types:read",
	"project_types:write",
	"library:read",
	"library:write",
	"library:review",
	"projects:read_all",
	"projects:moderate",
	"users:read",
	"users:write",
	"roles:read",
	"roles:write",
	"settings:read",
	"settings:write",
}

var knownPermissions = func() map[string]struct{} {
	set := make(map[string]struct{}, len(AdminPermissions))
	for _, permission := range AdminPermissions {
		set[permission] = struct{}{}
	}
	return set
}()

func ToAdminPermissions(values []string) []string {
	result := make([]string, 0, len(values))
	for _, value := range values {
		if _, ok := knownPermissions[value]; ok {
			result = append(result, value)
		}
	}
	return result
}

func HasPermission(granted []string, permission string) bool {
	for _, value := range granted {
		if value == permission {
			return true
		}
	}
	return false
}

// User 是后台用户视图；JSON 字段与 @snap3d/shared 的 adminUserSchema 一致。
type User struct {
	ID              string   `json:"id"`
	Email           string   `json:"email"`
	Username        string   `json:"username"`
	DisplayName     string   `json:"displayName"`
	AvatarURL       *string  `json:"avatarUrl"`
	RoleCode        string   `json:"roleCode"`
	RoleName        string   `json:"roleName"`
	Permissions     []string `json:"permissions"`
	MaxProjects     *int     `json:"maxProjects"`
	PreferredLocale string   `json:"preferredLocale"`
	IsActive        bool     `json:"isActive"`
	LastLoginAt     *string  `json:"lastLoginAt"`
	CreatedAt       string   `json:"createdAt"`
	UpdatedAt       string   `json:"updatedAt"`
}

// SessionUser 去掉后台专属字段，与 sessionUserSchema 一致。
type SessionUser struct {
	ID              string   `json:"id"`
	Email           string   `json:"email"`
	Username        string   `json:"username"`
	DisplayName     string   `json:"displayName"`
	AvatarURL       *string  `json:"avatarUrl"`
	RoleCode        string   `json:"roleCode"`
	RoleName        string   `json:"roleName"`
	Permissions     []string `json:"permissions"`
	MaxProjects     *int     `json:"maxProjects"`
	PreferredLocale string   `json:"preferredLocale"`
	IsActive        bool     `json:"isActive"`
}

func ToSessionUser(user User) SessionUser {
	permissions := user.Permissions
	if permissions == nil {
		permissions = []string{}
	}
	return SessionUser{
		ID:              user.ID,
		Email:           user.Email,
		Username:        user.Username,
		DisplayName:     user.DisplayName,
		AvatarURL:       user.AvatarURL,
		RoleCode:        user.RoleCode,
		RoleName:        user.RoleName,
		Permissions:     permissions,
		MaxProjects:     user.MaxProjects,
		PreferredLocale: user.PreferredLocale,
		IsActive:        user.IsActive,
	}
}

type SessionView struct {
	User     SessionUser `json:"user"`
	Audience string      `json:"audience"`
}

type LoginAccount struct {
	User
	PasswordHash string
}

type Role struct {
	Code        string   `json:"code"`
	Name        string   `json:"name"`
	Description *string  `json:"description"`
	Permissions []string `json:"permissions"`
	MaxProjects *int     `json:"maxProjects"`
	IsSystem    bool     `json:"isSystem"`
	SortOrder   int      `json:"sortOrder"`
}

type AuditLog struct {
	ID         string          `json:"id"`
	ActorID    *string         `json:"actorId"`
	ActorEmail *string         `json:"actorEmail"`
	Action     string          `json:"action"`
	TargetType *string         `json:"targetType"`
	TargetID   *string         `json:"targetId"`
	IP         *string         `json:"ip"`
	RequestID  *string         `json:"requestId"`
	Metadata   json.RawMessage `json:"metadata"`
	CreatedAt  string          `json:"createdAt"`
}

type ApiKey struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Prefix     string   `json:"prefix"`
	Scopes     []string `json:"scopes"`
	LastUsedAt *string  `json:"lastUsedAt"`
	ExpiresAt  *string  `json:"expiresAt"`
	RevokedAt  *string  `json:"revokedAt"`
	CreatedAt  string   `json:"createdAt"`
}

type Language struct {
	Code       string `json:"code"`
	NativeName string `json:"nativeName"`
	Direction  string `json:"direction"`
	IsEnabled  bool   `json:"isEnabled"`
	IsDefault  bool   `json:"isDefault"`
	SortOrder  int    `json:"sortOrder"`
	CreatedAt  string `json:"createdAt"`
	UpdatedAt  string `json:"updatedAt"`
}

type UserRef struct {
	ID string
}

type ListUsersParams struct {
	Page   int
	Limit  int
	Q      string
	Role   string
	Status string
}

type CreateUserInput struct {
	Email           string
	Username        string
	DisplayName     string
	PasswordHash    string
	RoleCode        string
	PreferredLocale string
	IsActive        bool
}

// UserPatch 使用 *T + *Set 表达“未提供”与“显式置空”的区别。
type UserPatch struct {
	Username        *string
	DisplayName     *string
	AvatarURL       *string
	AvatarURLSet    bool
	RoleCode        *string
	PreferredLocale *string
	IsActive        *bool
}

type RolePatch struct {
	Name           *string
	Description    *string
	DescriptionSet bool
	Permissions    []string
	PermissionsSet bool
	MaxProjects    *int
	MaxProjectsSet bool
}

type AuditEntry struct {
	ActorID    *string
	ActorEmail *string
	Action     string
	TargetType *string
	TargetID   *string
	IP         *string
	UserAgent  *string
	RequestID  *string
	Metadata   any
}

type ListAuditParams struct {
	Page    int
	Limit   int
	Action  string
	ActorID string
}

type ApiKeyInput struct {
	Name          string
	Prefix        string
	Scopes        []string
	ExpiresInDays *int
}

type CreateLanguageInput struct {
	Code       string
	NativeName string
	Direction  string
	IsEnabled  bool
	SortOrder  int
}

type LanguagePatch struct {
	NativeName *string
	Direction  *string
	IsEnabled  *bool
	SortOrder  *int
}

type Store interface {
	FindUserForLogin(ctx context.Context, identifier string) (*LoginAccount, error)
	FindUserByID(ctx context.Context, id string) (*User, error)
	TouchLastLogin(ctx context.Context, id string) error
	ListUsers(ctx context.Context, params ListUsersParams) ([]User, int, error)
	FindUserByEmail(ctx context.Context, email string) (*UserRef, error)
	FindUserByUsername(ctx context.Context, username string) (*UserRef, error)
	CreateUser(ctx context.Context, input CreateUserInput) (*User, error)
	UpdateUser(ctx context.Context, id string, patch UserPatch) (*User, error)
	UpdatePassword(ctx context.Context, id, passwordHash string) error
	CountActiveSuperAdmins(ctx context.Context, excludeID string) (int, error)

	ListRoles(ctx context.Context) ([]Role, error)
	FindRoleByCode(ctx context.Context, code string) (*Role, error)
	UpdateRole(ctx context.Context, code string, patch RolePatch) (*Role, error)

	WriteAudit(ctx context.Context, entry AuditEntry) error
	ListAuditLogs(ctx context.Context, params ListAuditParams) ([]AuditLog, int, error)

	CountActiveApiKeys(ctx context.Context, userID string) (int, error)
	CreateApiKey(ctx context.Context, userID string, input ApiKeyInput, keyHash string) (*ApiKey, error)
	ListApiKeys(ctx context.Context, userID string) ([]ApiKey, error)
	RevokeApiKey(ctx context.Context, userID, id string) (bool, error)

	ListLanguages(ctx context.Context) ([]Language, error)
	CreateLanguage(ctx context.Context, input CreateLanguageInput) (*Language, error)
	UpdateLanguage(ctx context.Context, code string, patch LanguagePatch) (*Language, error)
	SetDefaultLanguage(ctx context.Context, code string) (*Language, error)
	DeleteLanguage(ctx context.Context, code string) (string, error)
}
