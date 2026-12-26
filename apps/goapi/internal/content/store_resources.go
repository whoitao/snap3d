package content

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const materialSelect = `select id::text, key, owner_id::text, project_type_id::text, params, thumbnail_url, is_system, is_active, created_at, updated_at from materials`

func scanMaterial(row scanner) (*MaterialView, error) {
	var view MaterialView
	var params []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Key, &view.OwnerID, &view.ProjectTypeID, &params, &view.ThumbnailURL, &view.IsSystem, &view.IsActive, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.Params = normalizeStoredMaterialParams(params)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

func (s *PGStore) decorateMaterials(ctx context.Context, items []MaterialView, locale string) ([]MaterialView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "material", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "material", ids, locale)
	if err != nil {
		return nil, err
	}
	for index := range items {
		items[index].Translations = stats[items[index].ID]
		if record, ok := names[items[index].ID]; ok {
			items[index].Name = record.Name
		}
	}
	return items, nil
}

func scopedConditions(q, projectTypeID, status, translationTable, foreignKey, table, searchColumn string, args []any) ([]string, []any) {
	conditions := []string{}
	if q != "" {
		args = append(args, "%"+q+"%")
		conditions = append(conditions, fmt.Sprintf(`(%s ilike $%d or exists (select 1 from %s t where t.%s = %s.id and t.name ilike $%d))`, searchColumn, len(args), translationTable, foreignKey, table, len(args)))
	}
	if projectTypeID != "" {
		args = append(args, projectTypeID)
		conditions = append(conditions, fmt.Sprintf("project_type_id::text = $%d", len(args)))
	}
	if status == "active" {
		conditions = append(conditions, "is_active = true")
	} else if status == "inactive" {
		conditions = append(conditions, "is_active = false")
	}
	return conditions, args
}

func whereSQL(conditions []string) string {
	if len(conditions) == 0 {
		return ""
	}
	return " where " + strings.Join(conditions, " and ")
}

func (s *PGStore) ListMaterials(ctx context.Context, query MaterialQuery, displayLocale string) ([]MaterialView, int, error) {
	conditions, args := scopedConditions(query.Q, query.ProjectTypeID, query.Status, "material_translations", "material_id", "materials", "key", nil)
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from materials"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by key limit $%d offset $%d`, materialSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]MaterialView, 0)
	for rows.Next() {
		view, err := scanMaterial(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateMaterials(ctx, items, displayLocale)
	return items, total, err
}

func (s *PGStore) FindMaterialByID(ctx context.Context, id, displayLocale string) (*MaterialView, error) {
	view, err := scanMaterial(s.pool.QueryRow(ctx, materialSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateMaterials(ctx, []MaterialView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindMaterialByKey(ctx context.Context, key string) (*MaterialView, error) {
	return scanMaterial(s.pool.QueryRow(ctx, materialSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) CreateMaterial(ctx context.Context, input MaterialInput, displayLocale string) (*MaterialView, error) {
	var id string
	err := s.pool.QueryRow(ctx, `insert into materials (key, project_type_id, params, thumbnail_url, is_system, is_active) values ($1,$2::uuid,$3::jsonb,$4,true,$5) returning id::text`, input.Key, input.ProjectTypeID, string(input.Params), input.ThumbnailURL, input.IsActive).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, s.pool, "material", id, input.Name, nil, false); err != nil {
		return nil, err
	}
	return s.FindMaterialByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateMaterial(ctx context.Context, id string, patch MaterialPatch, displayLocale string) (*MaterialView, error) {
	existing, err := s.FindMaterialByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.ProjectTypeIDSet {
		args = append(args, patch.ProjectTypeID)
		sets = append(sets, fmt.Sprintf("project_type_id = $%d::uuid", len(args)))
	}
	if patch.ParamsSet {
		args = append(args, string(patch.Params))
		sets = append(sets, fmt.Sprintf("params = $%d::jsonb", len(args)))
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := s.pool.Exec(ctx, fmt.Sprintf(`update materials set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	if patch.Name != nil {
		if err := syncDefaultTranslation(ctx, s.pool, "material", id, *patch.Name, nil, false); err != nil {
			return nil, err
		}
	}
	return s.FindMaterialByID(ctx, id, displayLocale)
}

const environmentSelect = `select id::text, key, project_type_id::text, config, thumbnail_url, is_system, is_active, sort_order, created_at, updated_at from environments`

func scanEnvironment(row scanner) (*EnvironmentView, error) {
	var view EnvironmentView
	var config []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Key, &view.ProjectTypeID, &config, &view.ThumbnailURL, &view.IsSystem, &view.IsActive, &view.SortOrder, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.Config = normalizeStoredEnvironmentConfig(config)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

func (s *PGStore) decorateEnvironments(ctx context.Context, items []EnvironmentView, locale string) ([]EnvironmentView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "environment", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "environment", ids, locale)
	if err != nil {
		return nil, err
	}
	for index := range items {
		items[index].Translations = stats[items[index].ID]
		if record, ok := names[items[index].ID]; ok {
			items[index].Name = record.Name
		}
	}
	return items, nil
}

func (s *PGStore) ListEnvironments(ctx context.Context, query EnvironmentQuery, displayLocale string) ([]EnvironmentView, int, error) {
	conditions, args := scopedConditions(query.Q, query.ProjectTypeID, query.Status, "environment_translations", "environment_id", "environments", "key", nil)
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from environments"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by sort_order, key limit $%d offset $%d`, environmentSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]EnvironmentView, 0)
	for rows.Next() {
		view, err := scanEnvironment(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateEnvironments(ctx, items, displayLocale)
	return items, total, err
}

func (s *PGStore) FindEnvironmentByID(ctx context.Context, id, displayLocale string) (*EnvironmentView, error) {
	view, err := scanEnvironment(s.pool.QueryRow(ctx, environmentSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateEnvironments(ctx, []EnvironmentView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindEnvironmentByKey(ctx context.Context, key string) (*EnvironmentView, error) {
	return scanEnvironment(s.pool.QueryRow(ctx, environmentSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) CreateEnvironment(ctx context.Context, input EnvironmentInput, displayLocale string) (*EnvironmentView, error) {
	var id string
	err := s.pool.QueryRow(ctx, `insert into environments (key, project_type_id, config, thumbnail_url, is_system, is_active, sort_order) values ($1,$2::uuid,$3::jsonb,$4,true,$5,$6) returning id::text`, input.Key, input.ProjectTypeID, string(input.Config), input.ThumbnailURL, input.IsActive, input.SortOrder).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, s.pool, "environment", id, input.Name, nil, false); err != nil {
		return nil, err
	}
	return s.FindEnvironmentByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateEnvironment(ctx context.Context, id string, patch EnvironmentPatch, displayLocale string) (*EnvironmentView, error) {
	existing, err := s.FindEnvironmentByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.ProjectTypeIDSet {
		args = append(args, patch.ProjectTypeID)
		sets = append(sets, fmt.Sprintf("project_type_id = $%d::uuid", len(args)))
	}
	if patch.ConfigSet {
		args = append(args, string(patch.Config))
		sets = append(sets, fmt.Sprintf("config = $%d::jsonb", len(args)))
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	if patch.SortOrder != nil {
		add("sort_order", *patch.SortOrder)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := s.pool.Exec(ctx, fmt.Sprintf(`update environments set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	if patch.Name != nil {
		if err := syncDefaultTranslation(ctx, s.pool, "environment", id, *patch.Name, nil, false); err != nil {
			return nil, err
		}
	}
	return s.FindEnvironmentByID(ctx, id, displayLocale)
}

const lightSelect = `select id::text, key, project_type_id::text, kind, config, thumbnail_url, is_system, is_active, sort_order, created_at, updated_at from lights`

func scanLight(row scanner) (*LightView, error) {
	var view LightView
	var config []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Key, &view.ProjectTypeID, &view.Kind, &config, &view.ThumbnailURL, &view.IsSystem, &view.IsActive, &view.SortOrder, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.Config = normalizeStoredLightConfig(config)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

func (s *PGStore) decorateLights(ctx context.Context, items []LightView, locale string) ([]LightView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "light", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "light", ids, locale)
	if err != nil {
		return nil, err
	}
	for index := range items {
		items[index].Translations = stats[items[index].ID]
		if record, ok := names[items[index].ID]; ok {
			items[index].Name = record.Name
		}
	}
	return items, nil
}

func (s *PGStore) ListLights(ctx context.Context, query LightQuery, displayLocale string) ([]LightView, int, error) {
	conditions, args := scopedConditions(query.Q, query.ProjectTypeID, query.Status, "light_translations", "light_id", "lights", "key", nil)
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from lights"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by sort_order, key limit $%d offset $%d`, lightSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]LightView, 0)
	for rows.Next() {
		view, err := scanLight(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateLights(ctx, items, displayLocale)
	return items, total, err
}

func (s *PGStore) FindLightByID(ctx context.Context, id, displayLocale string) (*LightView, error) {
	view, err := scanLight(s.pool.QueryRow(ctx, lightSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateLights(ctx, []LightView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindLightByKey(ctx context.Context, key string) (*LightView, error) {
	return scanLight(s.pool.QueryRow(ctx, lightSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) CreateLight(ctx context.Context, input LightInput, displayLocale string) (*LightView, error) {
	var id string
	err := s.pool.QueryRow(ctx, `insert into lights (key, project_type_id, kind, config, thumbnail_url, is_system, is_active, sort_order) values ($1,$2::uuid,$3,$4::jsonb,$5,true,$6,$7) returning id::text`, input.Key, input.ProjectTypeID, input.Kind, string(input.Config), input.ThumbnailURL, input.IsActive, input.SortOrder).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, s.pool, "light", id, input.Name, nil, false); err != nil {
		return nil, err
	}
	return s.FindLightByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateLight(ctx context.Context, id string, patch LightPatch, displayLocale string) (*LightView, error) {
	existing, err := s.FindLightByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.ProjectTypeIDSet {
		args = append(args, patch.ProjectTypeID)
		sets = append(sets, fmt.Sprintf("project_type_id = $%d::uuid", len(args)))
	}
	if patch.Kind != nil {
		add("kind", *patch.Kind)
	}
	if patch.ConfigSet {
		args = append(args, string(patch.Config))
		sets = append(sets, fmt.Sprintf("config = $%d::jsonb", len(args)))
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	if patch.SortOrder != nil {
		add("sort_order", *patch.SortOrder)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := s.pool.Exec(ctx, fmt.Sprintf(`update lights set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	if patch.Name != nil {
		if err := syncDefaultTranslation(ctx, s.pool, "light", id, *patch.Name, nil, false); err != nil {
			return nil, err
		}
	}
	return s.FindLightByID(ctx, id, displayLocale)
}
