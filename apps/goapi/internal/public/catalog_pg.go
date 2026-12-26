package public

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (s *PGStore) ListPublicAssets(ctx context.Context, query LibraryQuery, locale string) ([]PublicAsset, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	conditions := []string{"a.is_active = true", "a.thumbnail_url <> ''", "(a.is_system = true or a.review_status = 'approved')"}
	args := make([]any, 0)
	if query.ProjectTypeID != "" {
		projectTypeID, err := uuidParam(query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, "(a.project_type_id is null or a.project_type_id = "+bindArgument(&args, projectTypeID)+")")
		config, err := s.readProjectTypeConfig(ctx, query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		whitelist := readCatalogWhitelist(config, "assetCategories")
		if whitelist != nil && len(whitelist) == 0 {
			return []PublicAsset{}, nil
		}
		if whitelist != nil {
			conditions = append(conditions, "a.category = any("+bindArgument(&args, whitelist)+"::text[])")
		}
	}
	if query.Category != "" {
		conditions = append(conditions, "a.category = "+bindArgument(&args, query.Category))
	}
	if len(query.Supports) > 0 {
		conditions = append(conditions, "a.kind = any("+bindArgument(&args, query.Supports)+"::text[])")
	}
	if query.Q != "" {
		condition := catalogSearchCondition(&args, "%"+normalizeCatalogSearch(query.Q)+"%", "a", "asset_preset_translations", "asset_preset_id", []string{"a.key", "a.category"}, true)
		conditions = append(conditions, condition)
	}
	args = append(args, query.Limit, query.Offset)
	sql := fmt.Sprintf(`select a.id::text, a.key, a.project_type_id::text, a.category, a.kind, a.geometry, a.material_id::text, a.thumbnail_url, a.triangle_count, a.family_key, a.variant_params, a.tags, a.sort_order from asset_presets a where %s order by a.sort_order, a.key limit $%d offset $%d`, strings.Join(conditions, " and "), len(args)-1, len(args))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicAsset, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicAsset
		var kind string
		var geometry, variantParams json.RawMessage
		if err := rows.Scan(&item.ID, &item.Key, &item.ProjectTypeID, &item.Category, &kind, &geometry, &item.MaterialID, &item.ThumbnailURL, &item.TriangleCount, &item.FamilyKey, &variantParams, &item.Tags, &item.SortOrder); err != nil {
			return nil, err
		}
		switch kind {
		case "procedural", "composite":
			item.Kind = kind
		default:
			item.Kind = "primitive"
		}
		item.Geometry = normalizeGeometry(geometry)
		item.VariantParams = normalizeVariantParams(variantParams)
		if item.Tags == nil {
			item.Tags = []string{}
		}
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "asset_preset_translations", "asset_preset_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) ListPublicMaterials(ctx context.Context, query LibraryQuery, locale string) ([]PublicMaterial, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	conditions := []string{"a.is_system = true", "a.is_active = true", "a.thumbnail_url <> ''"}
	args := make([]any, 0)
	if query.ProjectTypeID != "" {
		projectTypeID, err := uuidParam(query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, "(a.project_type_id is null or a.project_type_id = "+bindArgument(&args, projectTypeID)+")")
		config, err := s.readProjectTypeConfig(ctx, query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		whitelist := readCatalogWhitelist(config, "materialKeys")
		if whitelist != nil && len(whitelist) == 0 {
			return []PublicMaterial{}, nil
		}
		if whitelist != nil {
			conditions = append(conditions, "a.key = any("+bindArgument(&args, whitelist)+"::text[])")
		}
	}
	if query.Q != "" {
		condition := catalogSearchCondition(&args, "%"+normalizeCatalogSearch(query.Q)+"%", "a", "material_translations", "material_id", []string{"a.key"}, false)
		conditions = append(conditions, condition)
	}
	sql := fmt.Sprintf(`select a.id::text, coalesce(a.key, ''), a.project_type_id::text, a.params, a.thumbnail_url from materials a where %s order by a.key`, strings.Join(conditions, " and "))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicMaterial, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicMaterial
		var params json.RawMessage
		if err := rows.Scan(&item.ID, &item.Key, &item.ProjectTypeID, &params, &item.ThumbnailURL); err != nil {
			return nil, err
		}
		item.Params = normalizeMaterialParams(params)
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "material_translations", "material_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) ListPublicEnvironments(ctx context.Context, query LibraryQuery, locale string) ([]PublicEnvironment, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	conditions := []string{"a.is_system = true", "a.is_active = true", "a.thumbnail_url <> ''"}
	args := make([]any, 0)
	if query.ProjectTypeID != "" {
		projectTypeID, err := uuidParam(query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, "(a.project_type_id is null or a.project_type_id = "+bindArgument(&args, projectTypeID)+")")
		config, err := s.readProjectTypeConfig(ctx, query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		whitelist := readCatalogWhitelist(config, "environmentKeys")
		if whitelist != nil && len(whitelist) == 0 {
			return []PublicEnvironment{}, nil
		}
		if whitelist != nil {
			conditions = append(conditions, "a.key = any("+bindArgument(&args, whitelist)+"::text[])")
		}
	}
	if query.Q != "" {
		condition := catalogSearchCondition(&args, "%"+normalizeCatalogSearch(query.Q)+"%", "a", "environment_translations", "environment_id", []string{"a.key"}, false)
		conditions = append(conditions, condition)
	}
	sql := fmt.Sprintf(`select a.id::text, a.key, a.project_type_id::text, a.config, a.thumbnail_url, a.sort_order from environments a where %s order by a.sort_order, a.key`, strings.Join(conditions, " and "))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicEnvironment, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicEnvironment
		var config json.RawMessage
		if err := rows.Scan(&item.ID, &item.Key, &item.ProjectTypeID, &config, &item.ThumbnailURL, &item.SortOrder); err != nil {
			return nil, err
		}
		item.Config = normalizeEnvironmentConfig(config)
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "environment_translations", "environment_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) ListPublicLights(ctx context.Context, query LibraryQuery, locale string) ([]PublicLight, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	conditions := []string{"a.is_system = true", "a.is_active = true", "a.thumbnail_url <> ''"}
	args := make([]any, 0)
	if query.ProjectTypeID != "" {
		projectTypeID, err := uuidParam(query.ProjectTypeID)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, "(a.project_type_id is null or a.project_type_id = "+bindArgument(&args, projectTypeID)+")")
	}
	if query.Q != "" {
		condition := catalogSearchCondition(&args, "%"+normalizeCatalogSearch(query.Q)+"%", "a", "light_translations", "light_id", []string{"a.key"}, false)
		conditions = append(conditions, condition)
	}
	sql := fmt.Sprintf(`select a.id::text, a.key, a.project_type_id::text, a.kind, a.config, a.thumbnail_url, a.sort_order from lights a where %s order by a.sort_order, a.key`, strings.Join(conditions, " and "))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicLight, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicLight
		var config json.RawMessage
		if err := rows.Scan(&item.ID, &item.Key, &item.ProjectTypeID, &item.Kind, &config, &item.ThumbnailURL, &item.SortOrder); err != nil {
			return nil, err
		}
		item.Config = normalizeLightConfig(config, item.Kind)
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "light_translations", "light_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) ListPublicSceneTemplates(ctx context.Context, query SceneTemplateQuery, locale string) ([]PublicSceneTemplate, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	projectTypeID := query.ProjectTypeID
	if projectTypeID == "" && query.Code != "" {
		err := s.pool.QueryRow(ctx, `select id::text from project_types where code = $1 limit 1`, query.Code).Scan(&projectTypeID)
		if errors.Is(err, pgx.ErrNoRows) {
			return []PublicSceneTemplate{}, nil
		}
		if err != nil {
			return nil, err
		}
	}
	conditions := []string{"a.is_active = true", "a.thumbnail_url <> ''"}
	args := make([]any, 0)
	if projectTypeID != "" {
		uuid, err := uuidParam(projectTypeID)
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, "a.project_type_id = "+bindArgument(&args, uuid))
	}
	sql := fmt.Sprintf(`select a.id::text, a.key, a.project_type_id::text, a.scene, a.schema_version, a.thumbnail_url, a.is_default, a.sort_order from scene_templates a where %s order by a.is_default desc, a.sort_order, a.key`, strings.Join(conditions, " and "))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicSceneTemplate, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicSceneTemplate
		var scene json.RawMessage
		if err := rows.Scan(&item.ID, &item.Key, &item.ProjectTypeID, &scene, &item.SchemaVersion, &item.ThumbnailURL, &item.IsDefault, &item.SortOrder); err != nil {
			return nil, err
		}
		item.Scene = rawObject(scene)
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "scene_template_translations", "template_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}
