package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errStoreUnavailable = errors.New("auth database store is not configured")

type PGStore struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

func NewPGStore(pool *pgxpool.Pool, now func() time.Time) *PGStore {
	if now == nil {
		now = time.Now
	}
	return &PGStore{pool: pool, now: now}
}

const userSelect = `select u.id::text, u.email, u.username, u.display_name, u.avatar_url, u.role_code, r.name, r.permissions, r.max_projects, u.preferred_locale, u.is_active, u.last_login_at, u.created_at, u.updated_at from users u join roles r on r.code = u.role_code`

func (s *PGStore) FindUserByID(ctx context.Context, id string) (*User, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	user, err := s.scanUserRow(ctx, userSelect+` where u.id::text = $1 limit 1`, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return user, err
}

func (s *PGStore) scanUserRow(ctx context.Context, query string, args ...any) (*User, error) {
	var user User
	var permissions []string
	var maxProjects *int
	var lastLogin *time.Time
	var createdAt, updatedAt time.Time
	if err := s.pool.QueryRow(ctx, query, args...).Scan(
		&user.ID,
		&user.Email,
		&user.Username,
		&user.DisplayName,
		&user.AvatarURL,
		&user.RoleCode,
		&user.RoleName,
		&permissions,
		&maxProjects,
		&user.PreferredLocale,
		&user.IsActive,
		&lastLogin,
		&createdAt,
		&updatedAt,
	); err != nil {
		return nil, err
	}
	user.Permissions = ToAdminPermissions(permissions)
	user.MaxProjects = maxProjects
	user.LastLoginAt = isoTimePtr(lastLogin)
	user.CreatedAt = isoTime(createdAt)
	user.UpdatedAt = isoTime(updatedAt)
	return &user, nil
}

func (s *PGStore) FindUserForLogin(ctx context.Context, identifier string) (*LoginAccount, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	normalized := strings.ToLower(strings.TrimSpace(identifier))
	query := `select u.id::text, u.email, u.username, u.display_name, u.avatar_url, u.role_code, r.name, r.permissions, r.max_projects, u.preferred_locale, u.is_active, u.last_login_at, u.created_at, u.updated_at, u.password_hash
from users u join roles r on r.code = u.role_code
where lower(u.email) = $1 or lower(u.username) = $1 limit 1`
	var account LoginAccount
	var permissions []string
	var maxProjects *int
	var lastLogin *time.Time
	var createdAt, updatedAt time.Time
	err := s.pool.QueryRow(ctx, query, normalized).Scan(
		&account.ID,
		&account.Email,
		&account.Username,
		&account.DisplayName,
		&account.AvatarURL,
		&account.RoleCode,
		&account.RoleName,
		&permissions,
		&maxProjects,
		&account.PreferredLocale,
		&account.IsActive,
		&lastLogin,
		&createdAt,
		&updatedAt,
		&account.PasswordHash,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	account.Permissions = ToAdminPermissions(permissions)
	account.MaxProjects = maxProjects
	account.LastLoginAt = isoTimePtr(lastLogin)
	account.CreatedAt = isoTime(createdAt)
	account.UpdatedAt = isoTime(updatedAt)
	return &account, nil
}

func (s *PGStore) TouchLastLogin(ctx context.Context, id string) error {
	if s.pool == nil {
		return errStoreUnavailable
	}
	_, err := s.pool.Exec(ctx, `update users set last_login_at = now() where id::text = $1`, id)
	return err
}

func (s *PGStore) ListUsers(ctx context.Context, params ListUsersParams) ([]User, int, error) {
	if s.pool == nil {
		return nil, 0, errStoreUnavailable
	}
	conditions := make([]string, 0, 3)
	args := make([]any, 0, 4)
	if params.Q != "" {
		args = append(args, "%"+params.Q+"%")
		index := len(args)
		conditions = append(conditions, fmt.Sprintf("(u.email ilike $%d or u.username ilike $%d or u.display_name ilike $%d)", index, index, index))
	}
	if params.Role != "" {
		args = append(args, params.Role)
		conditions = append(conditions, fmt.Sprintf("u.role_code = $%d", len(args)))
	}
	if params.Status == "active" {
		conditions = append(conditions, "u.is_active = true")
	}
	if params.Status == "inactive" {
		conditions = append(conditions, "u.is_active = false")
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	args = append(args, params.Limit, (params.Page-1)*params.Limit)
	limitIndex := len(args) - 1
	offsetIndex := len(args)
	query := fmt.Sprintf(`%s%s order by u.created_at desc limit $%d offset $%d`, userSelect, where, limitIndex, offsetIndex)
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]User, 0)
	for rows.Next() {
		var user User
		var permissions []string
		var maxProjects *int
		var lastLogin *time.Time
		var createdAt, updatedAt time.Time
		if err := rows.Scan(
			&user.ID,
			&user.Email,
			&user.Username,
			&user.DisplayName,
			&user.AvatarURL,
			&user.RoleCode,
			&user.RoleName,
			&permissions,
			&maxProjects,
			&user.PreferredLocale,
			&user.IsActive,
			&lastLogin,
			&createdAt,
			&updatedAt,
		); err != nil {
			return nil, 0, err
		}
		user.Permissions = ToAdminPermissions(permissions)
		user.MaxProjects = maxProjects
		user.LastLoginAt = isoTimePtr(lastLogin)
		user.CreatedAt = isoTime(createdAt)
		user.UpdatedAt = isoTime(updatedAt)
		items = append(items, user)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	countQuery := "select count(*)::int from users u" + where
	var total int
	if err := s.pool.QueryRow(ctx, countQuery, args[:len(args)-2]...).Scan(&total); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (s *PGStore) FindUserByEmail(ctx context.Context, email string) (*UserRef, error) {
	return s.findUserRef(ctx, "email", email)
}

func (s *PGStore) FindUserByUsername(ctx context.Context, username string) (*UserRef, error) {
	return s.findUserRef(ctx, "username", username)
}

func (s *PGStore) findUserRef(ctx context.Context, column, value string) (*UserRef, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	var ref UserRef
	err := s.pool.QueryRow(ctx, fmt.Sprintf(`select id::text from users where lower(%s) = $1 limit 1`, column), strings.ToLower(strings.TrimSpace(value))).Scan(&ref.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &ref, nil
}

func (s *PGStore) CreateUser(ctx context.Context, input CreateUserInput) (*User, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	var id string
	err := s.pool.QueryRow(ctx, `insert into users (email, username, password_hash, display_name, role_code, preferred_locale, is_active) values ($1, $2, $3, $4, $5, $6, $7) returning id::text`,
		input.Email, input.Username, input.PasswordHash, input.DisplayName, input.RoleCode, input.PreferredLocale, input.IsActive,
	).Scan(&id)
	if err != nil {
		return nil, err
	}
	return s.FindUserByID(ctx, id)
}

func (s *PGStore) UpdateUser(ctx context.Context, id string, patch UserPatch) (*User, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	sets := make([]string, 0, 6)
	args := make([]any, 0, 7)
	if patch.Username != nil {
		args = append(args, *patch.Username)
		sets = append(sets, fmt.Sprintf("username = $%d", len(args)))
	}
	if patch.DisplayName != nil {
		args = append(args, *patch.DisplayName)
		sets = append(sets, fmt.Sprintf("display_name = $%d", len(args)))
	}
	if patch.AvatarURLSet {
		args = append(args, patch.AvatarURL)
		sets = append(sets, fmt.Sprintf("avatar_url = $%d", len(args)))
	}
	if patch.RoleCode != nil {
		args = append(args, *patch.RoleCode)
		sets = append(sets, fmt.Sprintf("role_code = $%d", len(args)))
	}
	if patch.PreferredLocale != nil {
		args = append(args, *patch.PreferredLocale)
		sets = append(sets, fmt.Sprintf("preferred_locale = $%d", len(args)))
	}
	if patch.IsActive != nil {
		args = append(args, *patch.IsActive)
		sets = append(sets, fmt.Sprintf("is_active = $%d", len(args)))
	}
	if len(sets) == 0 {
		return s.FindUserByID(ctx, id)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	query := fmt.Sprintf("update users set %s where id::text = $%d", strings.Join(sets, ", "), len(args))
	if _, err := s.pool.Exec(ctx, query, args...); err != nil {
		return nil, err
	}
	return s.FindUserByID(ctx, id)
}

func (s *PGStore) UpdatePassword(ctx context.Context, id, passwordHash string) error {
	if s.pool == nil {
		return errStoreUnavailable
	}
	_, err := s.pool.Exec(ctx, `update users set password_hash = $1, updated_at = now() where id::text = $2`, passwordHash, id)
	return err
}

func (s *PGStore) CountActiveSuperAdmins(ctx context.Context, excludeID string) (int, error) {
	if s.pool == nil {
		return 0, errStoreUnavailable
	}
	var total int
	err := s.pool.QueryRow(ctx, `select count(*)::int from users where role_code = 'super_admin' and is_active = true and ($1 = '' or id::text <> $1)`, excludeID).Scan(&total)
	return total, err
}

func scanRole(row pgx.Row) (*Role, error) {
	var role Role
	var permissions []string
	if err := row.Scan(&role.Code, &role.Name, &role.Description, &permissions, &role.MaxProjects, &role.IsSystem, &role.SortOrder); err != nil {
		return nil, err
	}
	role.Permissions = ToAdminPermissions(permissions)
	return &role, nil
}

func (s *PGStore) ListRoles(ctx context.Context) ([]Role, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	rows, err := s.pool.Query(ctx, `select code, name, description, permissions, max_projects, is_system, sort_order from roles order by sort_order, code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Role, 0)
	for rows.Next() {
		role, err := scanRole(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *role)
	}
	return items, rows.Err()
}

func (s *PGStore) FindRoleByCode(ctx context.Context, code string) (*Role, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	role, err := scanRole(s.pool.QueryRow(ctx, `select code, name, description, permissions, max_projects, is_system, sort_order from roles where code = $1 limit 1`, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return role, err
}

func (s *PGStore) UpdateRole(ctx context.Context, code string, patch RolePatch) (*Role, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	sets := make([]string, 0, 5)
	args := make([]any, 0, 6)
	if patch.Name != nil {
		args = append(args, *patch.Name)
		sets = append(sets, fmt.Sprintf("name = $%d", len(args)))
	}
	if patch.DescriptionSet {
		args = append(args, patch.Description)
		sets = append(sets, fmt.Sprintf("description = $%d", len(args)))
	}
	if patch.PermissionsSet {
		args = append(args, patch.Permissions)
		sets = append(sets, fmt.Sprintf("permissions = $%d", len(args)))
	}
	if patch.MaxProjectsSet {
		args = append(args, patch.MaxProjects)
		sets = append(sets, fmt.Sprintf("max_projects = $%d", len(args)))
	}
	if len(sets) > 0 {
		sets = append(sets, "updated_at = now()")
		args = append(args, code)
		query := fmt.Sprintf("update roles set %s where code = $%d", strings.Join(sets, ", "), len(args))
		if _, err := s.pool.Exec(ctx, query, args...); err != nil {
			return nil, err
		}
	}
	return s.FindRoleByCode(ctx, code)
}

func (s *PGStore) WriteAudit(ctx context.Context, entry AuditEntry) error {
	if s.pool == nil {
		return errStoreUnavailable
	}
	metadata := entry.Metadata
	if metadata == nil {
		metadata = map[string]any{}
	}
	encoded, err := json.Marshal(metadata)
	if err != nil {
		return err
	}
	var actorID any
	if entry.ActorID != nil {
		actorID = *entry.ActorID
	}
	var actorEmail any
	if entry.ActorEmail != nil {
		actorEmail = *entry.ActorEmail
	}
	var targetType, targetID, ip, userAgent, requestID any
	if entry.TargetType != nil {
		targetType = *entry.TargetType
	}
	if entry.TargetID != nil {
		targetID = *entry.TargetID
	}
	if entry.IP != nil {
		ip = *entry.IP
	}
	if entry.UserAgent != nil {
		userAgent = *entry.UserAgent
	}
	if entry.RequestID != nil {
		requestID = *entry.RequestID
	}
	_, err = s.pool.Exec(ctx, `insert into audit_logs (actor_id, actor_email, action, target_type, target_id, ip, user_agent, request_id, metadata) values (nullif($1::text, '')::uuid, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
		actorID, actorEmail, entry.Action, targetType, targetID, ip, userAgent, requestID, string(encoded))
	return err
}

func (s *PGStore) ListAuditLogs(ctx context.Context, params ListAuditParams) ([]AuditLog, int, error) {
	if s.pool == nil {
		return nil, 0, errStoreUnavailable
	}
	conditions := make([]string, 0, 2)
	args := make([]any, 0, 4)
	if params.Action != "" {
		args = append(args, params.Action)
		conditions = append(conditions, fmt.Sprintf("action = $%d", len(args)))
	}
	if params.ActorID != "" {
		args = append(args, params.ActorID)
		conditions = append(conditions, fmt.Sprintf("actor_id::text = $%d", len(args)))
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	args = append(args, params.Limit, (params.Page-1)*params.Limit)
	query := fmt.Sprintf(`select id::text, actor_id::text, actor_email, action, target_type, target_id, ip, request_id, metadata, created_at from audit_logs%s order by created_at desc limit $%d offset $%d`, where, len(args)-1, len(args))
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]AuditLog, 0)
	for rows.Next() {
		var item AuditLog
		var metadata json.RawMessage
		var createdAt time.Time
		if err := rows.Scan(&item.ID, &item.ActorID, &item.ActorEmail, &item.Action, &item.TargetType, &item.TargetID, &item.IP, &item.RequestID, &metadata, &createdAt); err != nil {
			return nil, 0, err
		}
		if len(metadata) == 0 {
			metadata = json.RawMessage(`{}`)
		}
		item.Metadata = metadata
		item.CreatedAt = isoTime(createdAt)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from audit_logs"+where, args[:len(args)-2]...).Scan(&total); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (s *PGStore) CountActiveApiKeys(ctx context.Context, userID string) (int, error) {
	if s.pool == nil {
		return 0, errStoreUnavailable
	}
	var total int
	err := s.pool.QueryRow(ctx, `select count(*)::int from api_keys where user_id::text = $1 and revoked_at is null and (expires_at is null or expires_at > now())`, userID).Scan(&total)
	return total, err
}

func scanApiKey(row pgx.Row) (*ApiKey, error) {
	var key ApiKey
	var scopes []string
	var lastUsedAt, expiresAt, revokedAt *time.Time
	var createdAt time.Time
	if err := row.Scan(&key.ID, &key.Name, &key.Prefix, &scopes, &lastUsedAt, &expiresAt, &revokedAt, &createdAt); err != nil {
		return nil, err
	}
	if scopes == nil {
		scopes = []string{}
	}
	key.Scopes = scopes
	key.LastUsedAt = isoTimePtr(lastUsedAt)
	key.ExpiresAt = isoTimePtr(expiresAt)
	key.RevokedAt = isoTimePtr(revokedAt)
	key.CreatedAt = isoTime(createdAt)
	return &key, nil
}

func (s *PGStore) CreateApiKey(ctx context.Context, userID string, input ApiKeyInput, keyHash string) (*ApiKey, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	var expiresAt *time.Time
	if input.ExpiresInDays != nil {
		value := s.now().Add(time.Duration(*input.ExpiresInDays) * 24 * time.Hour)
		expiresAt = &value
	}
	return scanApiKey(s.pool.QueryRow(ctx, `insert into api_keys (user_id, name, prefix, key_hash, scopes, expires_at) values ($1::text::uuid, $2, $3, $4, $5, $6) returning id::text, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at`,
		userID, input.Name, input.Prefix, keyHash, input.Scopes, expiresAt))
}

func (s *PGStore) ListApiKeys(ctx context.Context, userID string) ([]ApiKey, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	rows, err := s.pool.Query(ctx, `select id::text, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at from api_keys where user_id::text = $1 order by created_at desc`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]ApiKey, 0)
	for rows.Next() {
		key, err := scanApiKey(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *key)
	}
	return items, rows.Err()
}

func (s *PGStore) RevokeApiKey(ctx context.Context, userID, id string) (bool, error) {
	if s.pool == nil {
		return false, errStoreUnavailable
	}
	var revoked string
	err := s.pool.QueryRow(ctx, `update api_keys set revoked_at = now() where id::text = $1 and user_id::text = $2 and revoked_at is null returning id::text`, id, userID).Scan(&revoked)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, nil
}

func scanLanguage(row pgx.Row) (*Language, error) {
	var language Language
	var createdAt, updatedAt time.Time
	if err := row.Scan(&language.Code, &language.NativeName, &language.Direction, &language.IsEnabled, &language.IsDefault, &language.SortOrder, &createdAt, &updatedAt); err != nil {
		return nil, err
	}
	language.CreatedAt = isoTime(createdAt)
	language.UpdatedAt = isoTime(updatedAt)
	return &language, nil
}

func (s *PGStore) ListLanguages(ctx context.Context) ([]Language, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	rows, err := s.pool.Query(ctx, `select code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at from languages order by sort_order, code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Language, 0)
	for rows.Next() {
		language, err := scanLanguage(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *language)
	}
	return items, rows.Err()
}

func (s *PGStore) CreateLanguage(ctx context.Context, input CreateLanguageInput) (*Language, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	return scanLanguage(s.pool.QueryRow(ctx, `insert into languages (code, native_name, direction, is_enabled, sort_order) values ($1, $2, $3, $4, $5) returning code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at`,
		input.Code, input.NativeName, input.Direction, input.IsEnabled, input.SortOrder))
}

func (s *PGStore) UpdateLanguage(ctx context.Context, code string, patch LanguagePatch) (*Language, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	sets := make([]string, 0, 4)
	args := make([]any, 0, 5)
	if patch.NativeName != nil {
		args = append(args, *patch.NativeName)
		sets = append(sets, fmt.Sprintf("native_name = $%d", len(args)))
	}
	if patch.Direction != nil {
		args = append(args, *patch.Direction)
		sets = append(sets, fmt.Sprintf("direction = $%d", len(args)))
	}
	if patch.IsEnabled != nil {
		args = append(args, *patch.IsEnabled)
		sets = append(sets, fmt.Sprintf("is_enabled = $%d", len(args)))
	}
	if patch.SortOrder != nil {
		args = append(args, *patch.SortOrder)
		sets = append(sets, fmt.Sprintf("sort_order = $%d", len(args)))
	}
	if len(sets) == 0 {
		return s.findLanguage(ctx, code)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, code)
	query := fmt.Sprintf("update languages set %s where code = $%d returning code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at", strings.Join(sets, ", "), len(args))
	language, err := scanLanguage(s.pool.QueryRow(ctx, query, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return language, err
}

func (s *PGStore) findLanguage(ctx context.Context, code string) (*Language, error) {
	language, err := scanLanguage(s.pool.QueryRow(ctx, `select code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at from languages where code = $1 limit 1`, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return language, err
}

func (s *PGStore) SetDefaultLanguage(ctx context.Context, code string) (*Language, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var exists bool
	if err := tx.QueryRow(ctx, `select exists (select 1 from languages where code = $1)`, code).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, nil
	}
	// 部分唯一索引只允许一个默认语言：先清空旧默认，再设置新默认。
	if _, err := tx.Exec(ctx, `update languages set is_default = false, updated_at = now() where is_default = true`); err != nil {
		return nil, err
	}
	language, err := scanLanguage(tx.QueryRow(ctx, `update languages set is_default = true, is_enabled = true, updated_at = now() where code = $1 returning code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at`, code))
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return language, nil
}

func (s *PGStore) DeleteLanguage(ctx context.Context, code string) (string, error) {
	if s.pool == nil {
		return "", errStoreUnavailable
	}
	var isDefault bool
	err := s.pool.QueryRow(ctx, `select is_default from languages where code = $1 limit 1`, code).Scan(&isDefault)
	if errors.Is(err, pgx.ErrNoRows) {
		return "not_found", nil
	}
	if err != nil {
		return "", err
	}
	if isDefault {
		return "default", nil
	}
	if _, err := s.pool.Exec(ctx, `delete from languages where code = $1`, code); err != nil {
		return "", err
	}
	return "ok", nil
}

// IsUniqueViolation 判断 PostgreSQL 23505；供语言与用户创建复用。
func IsUniqueViolation(err error) bool {
	return pgErrorCode(err) == "23505"
}

// IsForeignKeyViolation 判断 PostgreSQL 23503。
func IsForeignKeyViolation(err error) bool {
	return pgErrorCode(err) == "23503"
}

func pgErrorCode(err error) string {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) {
		return pgErr.SQLState()
	}
	return ""
}
