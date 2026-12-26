package server

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"sync"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
)

const testSessionSecret = "snap3d-contract-secret"

// fakeAuthStore 是内存版 Store，用于验证 HTTP 契约与权限矩阵。
type fakeAuthStore struct {
	mu sync.Mutex

	users     map[string]*auth.User
	passwords map[string]string
	roles     map[string]*auth.Role
	audits    []auth.AuditEntry
	apiKeys   map[string][]auth.ApiKey
	languages []auth.Language
	sequence  int
}

func newFakeAuthStore() *fakeAuthStore {
	return &fakeAuthStore{
		users:     make(map[string]*auth.User),
		passwords: make(map[string]string),
		roles:     make(map[string]*auth.Role),
		apiKeys:   make(map[string][]auth.ApiKey),
	}
}

func (f *fakeAuthStore) nextID(prefix string) string {
	f.sequence++
	return fmt.Sprintf("%s%011d", prefix, f.sequence)
}

func (f *fakeAuthStore) addUser(user auth.User, password string) {
	f.users[user.ID] = &user
	f.passwords[user.ID] = password
}

func (f *fakeAuthStore) addRole(role auth.Role) {
	if role.Permissions == nil {
		role.Permissions = []string{}
	}
	f.roles[role.Code] = &role
}

func (f *fakeAuthStore) FindUserForLogin(_ context.Context, identifier string) (*auth.LoginAccount, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	normalized := strings.ToLower(strings.TrimSpace(identifier))
	for id, user := range f.users {
		if strings.ToLower(user.Email) == normalized || strings.ToLower(user.Username) == normalized {
			account := auth.LoginAccount{User: *user, PasswordHash: f.passwords[id]}
			return &account, nil
		}
	}
	return nil, nil
}

func (f *fakeAuthStore) FindUserByID(_ context.Context, id string) (*auth.User, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	user, ok := f.users[id]
	if !ok {
		return nil, nil
	}
	copyValue := *user
	return &copyValue, nil
}

func (f *fakeAuthStore) TouchLastLogin(_ context.Context, id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if user, ok := f.users[id]; ok {
		value := "2025-12-25T00:00:00.000Z"
		user.LastLoginAt = &value
	}
	return nil
}

func (f *fakeAuthStore) ListUsers(_ context.Context, params auth.ListUsersParams) ([]auth.User, int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	items := make([]auth.User, 0)
	for _, user := range f.users {
		if params.Q != "" && !strings.Contains(strings.ToLower(user.Email+user.Username+user.DisplayName), strings.ToLower(params.Q)) {
			continue
		}
		if params.Role != "" && user.RoleCode != params.Role {
			continue
		}
		if params.Status == "active" && !user.IsActive {
			continue
		}
		if params.Status == "inactive" && user.IsActive {
			continue
		}
		items = append(items, *user)
	}
	sort.Slice(items, func(i, j int) bool { return items[i].ID < items[j].ID })
	total := len(items)
	start := (params.Page - 1) * params.Limit
	if start > total {
		start = total
	}
	end := start + params.Limit
	if end > total {
		end = total
	}
	return items[start:end], total, nil
}

func (f *fakeAuthStore) FindUserByEmail(_ context.Context, email string) (*auth.UserRef, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for id, user := range f.users {
		if strings.EqualFold(user.Email, email) {
			return &auth.UserRef{ID: id}, nil
		}
	}
	return nil, nil
}

func (f *fakeAuthStore) FindUserByUsername(_ context.Context, username string) (*auth.UserRef, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for id, user := range f.users {
		if strings.EqualFold(user.Username, username) {
			return &auth.UserRef{ID: id}, nil
		}
	}
	return nil, nil
}

func (f *fakeAuthStore) CreateUser(_ context.Context, input auth.CreateUserInput) (*auth.User, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, user := range f.users {
		if strings.EqualFold(user.Email, input.Email) || strings.EqualFold(user.Username, input.Username) {
			return nil, fmt.Errorf("duplicate")
		}
	}
	role := f.roles[input.RoleCode]
	if role == nil {
		return nil, fmt.Errorf("missing role")
	}
	id := f.nextID("00000000-0000-4000-8000-")
	user := &auth.User{
		ID:              id,
		Email:           input.Email,
		Username:        input.Username,
		DisplayName:     input.DisplayName,
		RoleCode:        input.RoleCode,
		RoleName:        role.Name,
		Permissions:     role.Permissions,
		MaxProjects:     role.MaxProjects,
		PreferredLocale: input.PreferredLocale,
		IsActive:        input.IsActive,
		CreatedAt:       "2025-12-25T00:00:00.000Z",
		UpdatedAt:       "2025-12-25T00:00:00.000Z",
	}
	f.users[id] = user
	f.passwords[id] = input.PasswordHash
	copyValue := *user
	return &copyValue, nil
}

func (f *fakeAuthStore) UpdateUser(_ context.Context, id string, patch auth.UserPatch) (*auth.User, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	user, ok := f.users[id]
	if !ok {
		return nil, nil
	}
	if patch.Username != nil {
		user.Username = *patch.Username
	}
	if patch.DisplayName != nil {
		user.DisplayName = *patch.DisplayName
	}
	if patch.AvatarURLSet {
		user.AvatarURL = patch.AvatarURL
	}
	if patch.RoleCode != nil {
		user.RoleCode = *patch.RoleCode
		if role := f.roles[*patch.RoleCode]; role != nil {
			user.RoleName = role.Name
			user.Permissions = role.Permissions
			user.MaxProjects = role.MaxProjects
		}
	}
	if patch.PreferredLocale != nil {
		user.PreferredLocale = *patch.PreferredLocale
	}
	if patch.IsActive != nil {
		user.IsActive = *patch.IsActive
	}
	copyValue := *user
	return &copyValue, nil
}

func (f *fakeAuthStore) UpdatePassword(_ context.Context, id, passwordHash string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.passwords[id] = passwordHash
	return nil
}

func (f *fakeAuthStore) CountActiveSuperAdmins(_ context.Context, excludeID string) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	total := 0
	for id, user := range f.users {
		if id == excludeID {
			continue
		}
		if user.RoleCode == "super_admin" && user.IsActive {
			total++
		}
	}
	return total, nil
}

func (f *fakeAuthStore) ListRoles(context.Context) ([]auth.Role, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	codes := make([]string, 0, len(f.roles))
	for code := range f.roles {
		codes = append(codes, code)
	}
	sort.Strings(codes)
	items := make([]auth.Role, 0, len(codes))
	for _, code := range codes {
		items = append(items, *f.roles[code])
	}
	return items, nil
}

func (f *fakeAuthStore) FindRoleByCode(_ context.Context, code string) (*auth.Role, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	role, ok := f.roles[code]
	if !ok {
		return nil, nil
	}
	copyValue := *role
	return &copyValue, nil
}

func (f *fakeAuthStore) UpdateRole(_ context.Context, code string, patch auth.RolePatch) (*auth.Role, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	role, ok := f.roles[code]
	if !ok {
		return nil, nil
	}
	if patch.Name != nil {
		role.Name = *patch.Name
	}
	if patch.DescriptionSet {
		role.Description = patch.Description
	}
	if patch.PermissionsSet {
		role.Permissions = auth.ToAdminPermissions(patch.Permissions)
	}
	if patch.MaxProjectsSet {
		role.MaxProjects = patch.MaxProjects
	}
	copyValue := *role
	return &copyValue, nil
}

func (f *fakeAuthStore) WriteAudit(_ context.Context, entry auth.AuditEntry) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.audits = append(f.audits, entry)
	return nil
}

func (f *fakeAuthStore) auditsByAction(action string) []auth.AuditEntry {
	f.mu.Lock()
	defer f.mu.Unlock()
	result := make([]auth.AuditEntry, 0)
	for _, entry := range f.audits {
		if entry.Action == action {
			result = append(result, entry)
		}
	}
	return result
}

func (f *fakeAuthStore) ListAuditLogs(context.Context, auth.ListAuditParams) ([]auth.AuditLog, int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	items := make([]auth.AuditLog, 0, len(f.audits))
	for index, entry := range f.audits {
		items = append(items, auth.AuditLog{
			ID:        fmt.Sprintf("audit-%d", index),
			Action:    entry.Action,
			ActorID:   entry.ActorID,
			CreatedAt: "2025-12-25T00:00:00.000Z",
		})
	}
	return items, len(items), nil
}

func (f *fakeAuthStore) CountActiveApiKeys(_ context.Context, userID string) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.apiKeys[userID]), nil
}

func (f *fakeAuthStore) CreateApiKey(_ context.Context, userID string, input auth.ApiKeyInput, keyHash string) (*auth.ApiKey, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if keyHash == "" {
		return nil, fmt.Errorf("empty key hash")
	}
	key := auth.ApiKey{
		ID:        fmt.Sprintf("00000000-0000-4000-9000-%012d", len(f.apiKeys[userID])+1),
		Name:      input.Name,
		Prefix:    input.Prefix,
		Scopes:    input.Scopes,
		CreatedAt: "2025-12-25T00:00:00.000Z",
	}
	f.apiKeys[userID] = append(f.apiKeys[userID], key)
	copyValue := key
	return &copyValue, nil
}

func (f *fakeAuthStore) ListApiKeys(_ context.Context, userID string) ([]auth.ApiKey, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	items := make([]auth.ApiKey, len(f.apiKeys[userID]))
	copy(items, f.apiKeys[userID])
	return items, nil
}

func (f *fakeAuthStore) RevokeApiKey(_ context.Context, userID, id string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	items := f.apiKeys[userID]
	for index := range items {
		if items[index].ID == id {
			items = append(items[:index], items[index+1:]...)
			f.apiKeys[userID] = items
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeAuthStore) ListLanguages(context.Context) ([]auth.Language, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	items := make([]auth.Language, len(f.languages))
	copy(items, f.languages)
	return items, nil
}

func (f *fakeAuthStore) CreateLanguage(_ context.Context, input auth.CreateLanguageInput) (*auth.Language, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, language := range f.languages {
		if language.Code == input.Code {
			return nil, &pgconn.PgError{Code: "23505"}
		}
	}
	language := auth.Language{
		Code:       input.Code,
		NativeName: input.NativeName,
		Direction:  input.Direction,
		IsEnabled:  input.IsEnabled,
		SortOrder:  input.SortOrder,
		CreatedAt:  "2025-12-25T00:00:00.000Z",
		UpdatedAt:  "2025-12-25T00:00:00.000Z",
	}
	f.languages = append(f.languages, language)
	copyValue := language
	return &copyValue, nil
}

func (f *fakeAuthStore) UpdateLanguage(_ context.Context, code string, patch auth.LanguagePatch) (*auth.Language, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for index := range f.languages {
		if f.languages[index].Code != code {
			continue
		}
		if patch.NativeName != nil {
			f.languages[index].NativeName = *patch.NativeName
		}
		if patch.Direction != nil {
			f.languages[index].Direction = *patch.Direction
		}
		if patch.IsEnabled != nil {
			f.languages[index].IsEnabled = *patch.IsEnabled
		}
		if patch.SortOrder != nil {
			f.languages[index].SortOrder = *patch.SortOrder
		}
		copyValue := f.languages[index]
		return &copyValue, nil
	}
	return nil, nil
}

func (f *fakeAuthStore) SetDefaultLanguage(_ context.Context, code string) (*auth.Language, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	found := false
	for index := range f.languages {
		if f.languages[index].Code == code {
			found = true
		}
	}
	if !found {
		return nil, nil
	}
	for index := range f.languages {
		f.languages[index].IsDefault = f.languages[index].Code == code
		if f.languages[index].IsDefault {
			f.languages[index].IsEnabled = true
		}
	}
	for index := range f.languages {
		if f.languages[index].Code == code {
			copyValue := f.languages[index]
			return &copyValue, nil
		}
	}
	return nil, nil
}

func (f *fakeAuthStore) DeleteLanguage(_ context.Context, code string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for index := range f.languages {
		if f.languages[index].Code != code {
			continue
		}
		if f.languages[index].IsDefault {
			return "default", nil
		}
		f.languages = append(f.languages[:index], f.languages[index+1:]...)
		return "ok", nil
	}
	return "not_found", nil
}

type errUniqueViolation struct{}

func (errUniqueViolation) Error() string { return "duplicate key value violates unique constraint" }
