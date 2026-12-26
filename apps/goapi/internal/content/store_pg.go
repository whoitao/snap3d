package content

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errStoreUnavailable = errors.New("content store unavailable")

type dbExecutor interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// PGStore 是 P4 内容域 PostgreSQL 实现。
type PGStore struct {
	pool *pgxpool.Pool
}

func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

// ResolveLocale 与 Node resolveContentLocale 一致：query → Accept-Language → 默认语言。
func (s *PGStore) ResolveLocale(ctx context.Context, requested, acceptLanguage string) (string, error) {
	languages, err := readLanguages(ctx, s.pool)
	if err != nil {
		return "", err
	}
	enabled := make([]Language, 0, len(languages))
	byLower := map[string]string{}
	for _, language := range languages {
		if language.IsEnabled {
			enabled = append(enabled, language)
			byLower[strings.ToLower(language.Code)] = language.Code
		}
	}
	defaultLocale := "zh-CN"
	for _, language := range languages {
		if language.IsDefault {
			defaultLocale = language.Code
			break
		}
	}
	pick := func(value string) string {
		tag := strings.TrimSpace(value)
		if tag == "" {
			return ""
		}
		if exact := byLower[strings.ToLower(tag)]; exact != "" {
			return exact
		}
		base := strings.ToLower(strings.Split(tag, "-")[0])
		for _, language := range enabled {
			if strings.ToLower(strings.Split(language.Code, "-")[0]) == base {
				return language.Code
			}
		}
		return ""
	}
	if locale := pick(requested); locale != "" {
		return locale, nil
	}
	for _, part := range strings.Split(acceptLanguage, ",") {
		if locale := pick(strings.Split(part, ";")[0]); locale != "" {
			return locale, nil
		}
	}
	return defaultLocale, nil
}

func isNoRows(err error) bool { return errors.Is(err, pgx.ErrNoRows) }

// IsUniqueViolation 暴露 23505，供 handler 转成 409。
func IsUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func isoTime(value time.Time) string { return value.UTC().Format(time.RFC3339Nano) }

func isoTimePtr(value *time.Time) *string {
	if value == nil {
		return nil
	}
	text := isoTime(*value)
	return &text
}

func rawOrEmpty(raw []byte, fallback string) json.RawMessage {
	if len(raw) == 0 || string(raw) == "null" {
		return json.RawMessage(fallback)
	}
	return json.RawMessage(raw)
}

func normalizeStoredProjectTypeConfig(raw []byte) json.RawMessage {
	normalized, err := normalizeProjectTypeConfigValue(decodeRawValue(raw), "config")
	if err != nil {
		normalized, _ = normalizeProjectTypeConfigValue(nil, "config")
	}
	return normalized
}

func normalizeStoredDefaultScene(raw []byte) json.RawMessage {
	normalized, err := normalizeDefaultSceneValue(decodeRawValue(raw), "defaultScene")
	if err != nil {
		return json.RawMessage(`{}`)
	}
	return normalized
}

func normalizeStoredMaterialParams(raw []byte) json.RawMessage {
	normalized, err := normalizeMaterialParamsValue(decodeRawValue(raw), "params", false)
	if err != nil {
		normalized, _ = normalizeMaterialParamsValue(map[string]any{}, "params", false)
	}
	return normalized
}

func normalizeStoredEnvironmentConfig(raw []byte) json.RawMessage {
	normalized, err := normalizeEnvironmentConfigValue(decodeRawValue(raw), "config")
	if err != nil {
		normalized, _ = normalizeEnvironmentConfigValue(map[string]any{}, "config")
	}
	return normalized
}

func normalizeStoredLightConfig(raw []byte) json.RawMessage {
	normalized, err := normalizeLightConfigValue(decodeRawValue(raw), "config")
	if err != nil {
		normalized, _ = normalizeLightConfigValue(map[string]any{}, "config")
	}
	return normalized
}

func parseStoredGeometry(raw []byte) (*Geometry, json.RawMessage) {
	geometry, err := ParseGeometry(decodeRawValue(raw))
	if err != nil {
		geometry, _ = ParseGeometry(map[string]any{"kind": "primitive", "shape": "box", "params": map[string]any{"width": 1, "height": 1, "depth": 1}})
	}
	return geometry, rawJSON(geometry.Raw)
}

func readLanguages(ctx context.Context, executor dbExecutor) ([]Language, error) {
	rows, err := executor.Query(ctx, `select code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at from languages order by sort_order, code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	languages := make([]Language, 0)
	for rows.Next() {
		var language Language
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&language.Code, &language.NativeName, &language.Direction, &language.IsEnabled, &language.IsDefault, &language.SortOrder, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		language.CreatedAt, language.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
		languages = append(languages, language)
	}
	return languages, rows.Err()
}

func readDefaultLocale(ctx context.Context, executor dbExecutor) (string, error) {
	var locale string
	err := executor.QueryRow(ctx, `select code from languages where is_default = true limit 1`).Scan(&locale)
	if isNoRows(err) {
		return "", nil
	}
	return locale, err
}

func loadTranslationStats(ctx context.Context, executor dbExecutor, entity string, ids []string) (map[string]TranslationStats, error) {
	stats := make(map[string]TranslationStats, len(ids))
	if len(ids) == 0 {
		return stats, nil
	}
	definition := TranslationEntities[entity]
	languages, err := readLanguages(ctx, executor)
	if err != nil {
		return nil, err
	}
	enabled := make(map[string]bool)
	total := 0
	for _, language := range languages {
		if language.IsEnabled || language.IsDefault {
			total++
			enabled[language.Code] = true
		}
	}
	query := fmt.Sprintf(`select %s::text, locale, name from %s where %s::text = any($1::text[])`, definition.IDColumn, definition.TranslationTable, definition.IDColumn)
	rows, err := executor.Query(ctx, query, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, locale string
		var name *string
		if err := rows.Scan(&id, &locale, &name); err != nil {
			return nil, err
		}
		if enabled[locale] && name != nil {
			entry := stats[id]
			entry.Total = total
			entry.Translated++
			stats[id] = entry
		}
	}
	for _, id := range ids {
		entry := stats[id]
		entry.Total = total
		stats[id] = entry
	}
	return stats, rows.Err()
}

func loadDisplayTranslations(ctx context.Context, executor dbExecutor, entity string, ids []string, locale string) (map[string]TranslationRecord, error) {
	result := make(map[string]TranslationRecord, len(ids))
	if len(ids) == 0 {
		return result, nil
	}
	defaultLocale, err := readDefaultLocale(ctx, executor)
	if err != nil {
		return nil, err
	}
	fallback := locale
	if fallback == "" {
		fallback = defaultLocale
	}
	locales := []string{fallback}
	if defaultLocale != "" && defaultLocale != fallback {
		locales = append(locales, defaultLocale)
	}
	definition := TranslationEntities[entity]
	query := fmt.Sprintf(`select %s::text, locale, name, description from %s where %s::text = any($1::text[]) and locale = any($2::text[])`, definition.IDColumn, definition.TranslationTable, definition.IDColumn)
	rows, err := executor.Query(ctx, query, ids, locales)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type record struct {
		locale string
		value  TranslationRecord
	}
	candidates := make(map[string][]record)
	for rows.Next() {
		var id, locale, name string
		var description *string
		if err := rows.Scan(&id, &locale, &name, &description); err != nil {
			return nil, err
		}
		candidates[id] = append(candidates[id], record{locale: locale, value: TranslationRecord{Name: name, Description: description}})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, id := range ids {
		chosen := TranslationRecord{Name: id}
		for _, wanted := range locales {
			found := false
			for _, candidate := range candidates[id] {
				if candidate.locale == wanted {
					chosen, found = candidate.value, true
					break
				}
			}
			if found {
				break
			}
		}
		result[id] = chosen
	}
	return result, nil
}

func upsertTranslationRow(ctx context.Context, executor dbExecutor, entity, entityID, locale string, input TranslationInput, now time.Time) error {
	definition := TranslationEntities[entity]
	query := fmt.Sprintf(`insert into %s (%s, locale, name, description, updated_at) values ($1::uuid, $2, $3, $4, $5) on conflict (%s, locale) do update set name = excluded.name, description = excluded.description, updated_at = excluded.updated_at`, definition.TranslationTable, definition.IDColumn, definition.IDColumn)
	_, err := executor.Exec(ctx, query, entityID, locale, input.Name, input.Description, now)
	return err
}

func syncDefaultTranslation(ctx context.Context, executor dbExecutor, entity, entityID, name string, description *string, descriptionProvided bool) error {
	defaultLocale, err := readDefaultLocale(ctx, executor)
	if err != nil || defaultLocale == "" {
		return err
	}
	definition := TranslationEntities[entity]
	var existingDescription *string
	query := fmt.Sprintf(`select description from %s where %s::text = $1 and locale = $2`, definition.TranslationTable, definition.IDColumn)
	if err := executor.QueryRow(ctx, query, entityID, defaultLocale).Scan(&existingDescription); err != nil && !isNoRows(err) {
		return err
	}
	resolved := existingDescription
	if description != nil {
		resolved = description
	}
	return upsertTranslationRow(ctx, executor, entity, entityID, defaultLocale, TranslationInput{Name: name, Description: resolved}, time.Now())
}

// —— 项目类型 ——

func scanProjectType(row pgx.Row) (*ProjectTypeView, error) {
	var view ProjectTypeView
	var config, defaultScene []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Code, &view.Unit, &view.DisplayUnit, &view.GridSize, &config, &defaultScene, &view.CoverURL, &view.IsActive, &view.SortOrder, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.Config = normalizeStoredProjectTypeConfig(config)
	view.DefaultScene = normalizeStoredDefaultScene(defaultScene)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

const projectTypeSelect = `select id::text, code, unit, display_unit, grid_size, config, default_scene, cover_url, is_active, sort_order, created_at, updated_at from project_types`

func (s *PGStore) decorateProjectTypes(ctx context.Context, items []ProjectTypeView, locale string) ([]ProjectTypeView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "project_type", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "project_type", ids, locale)
	if err != nil {
		return nil, err
	}
	for index := range items {
		items[index].Translations = stats[items[index].ID]
		if record, ok := names[items[index].ID]; ok {
			items[index].Name, items[index].Description = record.Name, record.Description
		}
	}
	return items, nil
}

func (s *PGStore) ListProjectTypes(ctx context.Context, query ProjectTypeQuery, displayLocale string) ([]ProjectTypeView, int, error) {
	conditions := []string{}
	args := []any{}
	if query.Q != "" {
		args = append(args, "%"+query.Q+"%")
		conditions = append(conditions, fmt.Sprintf(`(code ilike $%d or exists (select 1 from project_type_translations t where t.project_type_id = project_types.id and t.name ilike $%d))`, len(args), len(args)))
	}
	if query.Status == "active" {
		conditions = append(conditions, "is_active = true")
	} else if query.Status == "inactive" {
		conditions = append(conditions, "is_active = false")
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from project_types"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by sort_order, code limit $%d offset $%d`, projectTypeSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]ProjectTypeView, 0)
	for rows.Next() {
		var view ProjectTypeView
		var config, scene []byte
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&view.ID, &view.Code, &view.Unit, &view.DisplayUnit, &view.GridSize, &config, &scene, &view.CoverURL, &view.IsActive, &view.SortOrder, &createdAt, &updatedAt); err != nil {
			return nil, 0, err
		}
		view.Config, view.DefaultScene = normalizeStoredProjectTypeConfig(config), normalizeStoredDefaultScene(scene)
		view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
		items = append(items, view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateProjectTypes(ctx, items, displayLocale)
	return items, total, err
}

func (s *PGStore) FindProjectTypeByID(ctx context.Context, id, displayLocale string) (*ProjectTypeView, error) {
	view, err := scanProjectType(s.pool.QueryRow(ctx, projectTypeSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateProjectTypes(ctx, []ProjectTypeView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindProjectTypeByCode(ctx context.Context, code string) (*ProjectTypeView, error) {
	return scanProjectType(s.pool.QueryRow(ctx, projectTypeSelect+` where code = $1 limit 1`, code))
}

func (s *PGStore) CreateProjectType(ctx context.Context, input ProjectTypeInput, displayLocale string) (*ProjectTypeView, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var id string
	err = tx.QueryRow(ctx, `insert into project_types (code, unit, display_unit, grid_size, config, default_scene, cover_url, is_active, sort_order) values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9) returning id::text`,
		input.Code, input.Unit, input.DisplayUnit, input.GridSize, string(input.Config), string(input.DefaultScene), input.CoverURL, input.IsActive, input.SortOrder).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, tx, "project_type", id, input.Name, input.Description, true); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.FindProjectTypeByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateProjectType(ctx context.Context, id string, patch ProjectTypePatch, displayLocale string) (*ProjectTypeView, error) {
	existing, err := s.FindProjectTypeByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	if patch.Unit != nil {
		add("unit", *patch.Unit)
	}
	if patch.DisplayUnit != nil {
		add("display_unit", *patch.DisplayUnit)
	}
	if patch.GridSize != nil {
		add("grid_size", *patch.GridSize)
	}
	if patch.ConfigSet {
		args = append(args, string(patch.Config))
		sets = append(sets, fmt.Sprintf("config = $%d::jsonb", len(args)))
	}
	if patch.DefaultSceneSet {
		args = append(args, string(patch.DefaultScene))
		sets = append(sets, fmt.Sprintf("default_scene = $%d::jsonb", len(args)))
	}
	if patch.CoverURLSet {
		add("cover_url", patch.CoverURL)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	if patch.SortOrder != nil {
		add("sort_order", *patch.SortOrder)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := tx.Exec(ctx, fmt.Sprintf(`update project_types set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	if patch.Name != nil || patch.DescriptionSet {
		locale := displayLocale
		if locale == "" {
			locale, err = readDefaultLocale(ctx, tx)
			if err != nil {
				return nil, err
			}
		}
		if locale != "" {
			var currentName string
			var currentDescription *string
			if err := tx.QueryRow(ctx, `select name, description from project_type_translations where project_type_id::text = $1 and locale = $2`, id, locale).Scan(&currentName, &currentDescription); err != nil && !isNoRows(err) {
				return nil, err
			}
			name := currentName
			if patch.Name != nil {
				name = *patch.Name
			}
			description := currentDescription
			if patch.DescriptionSet {
				description = patch.Description
			}
			if name != "" {
				if err := upsertTranslationRow(ctx, tx, "project_type", id, locale, TranslationInput{Name: name, Description: description}, time.Now()); err != nil {
					return nil, err
				}
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.FindProjectTypeByID(ctx, id, displayLocale)
}
