package content

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"golang.org/x/text/unicode/norm"
)

type SceneTemplateView struct {
	ID            string           `json:"id"`
	Key           string           `json:"key"`
	ProjectTypeID string           `json:"projectTypeId"`
	Name          string           `json:"name"`
	Description   *string          `json:"description"`
	Scene         json.RawMessage  `json:"scene"`
	SchemaVersion int              `json:"schemaVersion"`
	ThumbnailURL  *string          `json:"thumbnailUrl"`
	IsDefault     bool             `json:"isDefault"`
	IsActive      bool             `json:"isActive"`
	SortOrder     int              `json:"sortOrder"`
	Translations  TranslationStats `json:"translations"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

type SceneTemplateQuery struct {
	PaginationQuery
	Q             string
	ProjectTypeID string
	Status        string
	Locale        string
}

type SceneTemplateInput struct {
	Key           string
	ProjectTypeID string
	Name          string
	Description   *string
	Scene         json.RawMessage
	SchemaVersion int
	ThumbnailURL  *string
	IsDefault     bool
	IsActive      bool
	SortOrder     int
}

type SceneTemplatePatch struct {
	Key             *string
	ProjectTypeID   *string
	Name            *string
	Description     *string
	DescriptionSet  bool
	Scene           json.RawMessage
	SceneSet        bool
	SchemaVersion   *int
	ThumbnailURL    *string
	ThumbnailURLSet bool
	IsDefault       *bool
	IsActive        *bool
	SortOrder       *int
	FieldCount      int
}

type UserAssetInput struct {
	OwnerID       string
	ProjectTypeID string
	Name          string
	Description   *string
	Category      string
	Geometry      json.RawMessage
	ThumbnailURL  *string
}

type UserAssetQuery struct {
	PaginationQuery
	ProjectTypeID string
	ReviewStatus  string
}

type AdminProjectView struct {
	ID               string  `json:"id"`
	Name             string  `json:"name"`
	Description      *string `json:"description"`
	OwnerID          string  `json:"ownerId"`
	OwnerEmail       string  `json:"ownerEmail"`
	OwnerDisplayName string  `json:"ownerDisplayName"`
	ProjectTypeID    string  `json:"projectTypeId"`
	ProjectTypeCode  string  `json:"projectTypeCode"`
	ProjectTypeName  string  `json:"projectTypeName"`
	Status           string  `json:"status"`
	Visibility       string  `json:"visibility"`
	Slug             *string `json:"slug"`
	ThumbnailURL     *string `json:"thumbnailUrl"`
	Revision         int     `json:"revision"`
	Featured         bool    `json:"featured"`
	FeaturedSort     int     `json:"featuredSort"`
	PublishedAt      *string `json:"publishedAt"`
	LastSavedAt      *string `json:"lastSavedAt"`
	CreatedAt        string  `json:"createdAt"`
	UpdatedAt        string  `json:"updatedAt"`
}

type AdminProjectQuery struct {
	PaginationQuery
	Q             string
	Owner         string
	Status        string
	Visibility    string
	ProjectTypeID string
	Featured      string
}

type FeaturedPatch struct {
	Featured     *bool
	FeaturedSort *int
}

type ShowcaseStats struct {
	Total          int `json:"total"`
	Day30          int `json:"day30"`
	Day7           int `json:"day7"`
	ShareOpenCount int `json:"shareOpenCount"`
	UniqueSharers  int `json:"uniqueSharers"`
}

func init() {
	TranslationEntities["scene_template"] = TranslationEntity{
		Entity:           "scene_template",
		Table:            "scene_templates",
		TranslationTable: "scene_template_translations",
		IDColumn:         "template_id",
	}
}

const sceneTemplateSelect = `select id::text, key, project_type_id::text, scene, schema_version, thumbnail_url, is_default, is_active, sort_order, created_at, updated_at from scene_templates`

func scanSceneTemplate(row scanner) (*SceneTemplateView, error) {
	var view SceneTemplateView
	var scene []byte
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Key, &view.ProjectTypeID, &scene, &view.SchemaVersion, &view.ThumbnailURL, &view.IsDefault, &view.IsActive, &view.SortOrder, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.Scene = rawOrEmpty(scene, `{}`)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

func (s *PGStore) decorateSceneTemplates(ctx context.Context, items []SceneTemplateView, locale string) ([]SceneTemplateView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "scene_template", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "scene_template", ids, locale)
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

func (s *PGStore) FindDefaultSceneTemplate(ctx context.Context, projectTypeID string) (*SceneTemplateView, error) {
	var id string
	err := s.pool.QueryRow(ctx, `select id::text from scene_templates where project_type_id::text = $1 and is_default = true and is_active = true limit 1`, projectTypeID).Scan(&id)
	if isNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return s.FindSceneTemplateByID(ctx, id, "")
}

func (s *PGStore) ListSceneTemplates(ctx context.Context, query SceneTemplateQuery, displayLocale string) ([]SceneTemplateView, int, error) {
	conditions, args := []string{}, []any{}
	if query.ProjectTypeID != "" {
		args = append(args, query.ProjectTypeID)
		conditions = append(conditions, fmt.Sprintf("project_type_id::text = $%d", len(args)))
	}
	if query.Status == "active" {
		conditions = append(conditions, "is_active = true")
	} else if query.Status == "inactive" {
		conditions = append(conditions, "is_active = false")
	}
	if query.Q != "" {
		args = append(args, "%"+query.Q+"%")
		conditions = append(conditions, fmt.Sprintf(`(key ilike $%d or exists (select 1 from scene_template_translations t where t.template_id = scene_templates.id and t.name ilike $%d))`, len(args), len(args)))
	}
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from scene_templates"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by is_default desc, sort_order, key limit $%d offset $%d`, sceneTemplateSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]SceneTemplateView, 0)
	for rows.Next() {
		view, err := scanSceneTemplate(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateSceneTemplates(ctx, items, displayLocale)
	return items, total, err
}

func (s *PGStore) FindSceneTemplateByID(ctx context.Context, id, displayLocale string) (*SceneTemplateView, error) {
	view, err := scanSceneTemplate(s.pool.QueryRow(ctx, sceneTemplateSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateSceneTemplates(ctx, []SceneTemplateView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindSceneTemplateByKey(ctx context.Context, key string) (*SceneTemplateView, error) {
	return scanSceneTemplate(s.pool.QueryRow(ctx, sceneTemplateSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) CreateSceneTemplate(ctx context.Context, input SceneTemplateInput, displayLocale string) (*SceneTemplateView, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if input.IsDefault {
		if _, err := tx.Exec(ctx, `update scene_templates set is_default = false, updated_at = now() where project_type_id::text = $1 and is_default = true`, input.ProjectTypeID); err != nil {
			return nil, err
		}
	}
	var id string
	err = tx.QueryRow(ctx, `insert into scene_templates (key, project_type_id, scene, schema_version, thumbnail_url, is_default, is_active, sort_order) values ($1,$2::uuid,$3::jsonb,$4,$5,$6,$7,$8) returning id::text`,
		input.Key, input.ProjectTypeID, string(input.Scene), input.SchemaVersion, input.ThumbnailURL, input.IsDefault, input.IsActive, input.SortOrder).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, tx, "scene_template", id, input.Name, input.Description, true); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.FindSceneTemplateByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateSceneTemplate(ctx context.Context, id string, patch SceneTemplatePatch, displayLocale string) (*SceneTemplateView, error) {
	existing, err := s.FindSceneTemplateByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	targetTypeID := existing.ProjectTypeID
	if patch.ProjectTypeID != nil {
		targetTypeID = *patch.ProjectTypeID
	}
	wantsDefault := existing.IsDefault
	if patch.IsDefault != nil {
		wantsDefault = *patch.IsDefault
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if wantsDefault && ((patch.IsDefault != nil && *patch.IsDefault) || patch.ProjectTypeID != nil) {
		if _, err := tx.Exec(ctx, `update scene_templates set is_default = false, updated_at = now() where project_type_id::text = $1 and is_default = true and id::text <> $2`, targetTypeID, id); err != nil {
			return nil, err
		}
	}

	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.ProjectTypeID != nil {
		args = append(args, *patch.ProjectTypeID)
		sets = append(sets, fmt.Sprintf("project_type_id = $%d::uuid", len(args)))
	}
	if patch.SceneSet {
		args = append(args, string(patch.Scene))
		sets = append(sets, fmt.Sprintf("scene = $%d::jsonb", len(args)))
	}
	if patch.SchemaVersion != nil {
		add("schema_version", *patch.SchemaVersion)
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.IsDefault != nil {
		add("is_default", *patch.IsDefault)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	if patch.SortOrder != nil {
		add("sort_order", *patch.SortOrder)
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := tx.Exec(ctx, fmt.Sprintf(`update scene_templates set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}

	if patch.Name != nil || patch.DescriptionSet {
		translations, err := loadDisplayTranslations(ctx, tx, "scene_template", []string{id}, "")
		if err != nil {
			return nil, err
		}
		current := translations[id]
		name := current.Name
		if patch.Name != nil {
			name = *patch.Name
		}
		description := current.Description
		if patch.DescriptionSet {
			description = patch.Description
		}
		if description != nil {
			if err := syncDefaultTranslation(ctx, tx, "scene_template", id, name, description, true); err != nil {
				return nil, err
			}
		} else {
			locale, err := readDefaultLocale(ctx, tx)
			if err != nil {
				return nil, err
			}
			if locale != "" {
				if err := upsertTranslationRow(ctx, tx, "scene_template", id, locale, TranslationInput{Name: name, Description: nil}, time.Now()); err != nil {
					return nil, err
				}
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.FindSceneTemplateByID(ctx, id, displayLocale)
}

func createUserAssetKey(name string) (string, error) {
	normalized := strings.ToLower(norm.NFKD.String(name))
	var slug strings.Builder
	separator := false
	for _, char := range normalized {
		if (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') {
			slug.WriteRune(char)
			separator = false
		} else if slug.Len() > 0 && !separator {
			slug.WriteByte('-')
			separator = true
		}
	}
	prefix := strings.Trim(slug.String(), "-")
	if len(prefix) > 24 {
		prefix = prefix[:24]
	}
	if prefix == "" {
		prefix = "asset"
	}
	id, err := randomUUID()
	if err != nil {
		return "", err
	}
	return "user." + prefix + "." + strings.ReplaceAll(id, "-", ""), nil
}

func (s *PGStore) CreateUserAsset(ctx context.Context, input UserAssetInput, displayLocale string) (*AssetPresetView, error) {
	key, err := createUserAssetKey(input.Name)
	if err != nil {
		return nil, err
	}
	geometry, _ := ParseGeometry(decodeRawValue(input.Geometry))
	bbox, anchors, metrics := computeAssetMeta(geometry, nil)
	var parsed struct {
		Triangles int `json:"triangles"`
	}
	_ = json.Unmarshal(metrics, &parsed)
	var id string
	err = s.pool.QueryRow(ctx, `insert into asset_presets (key, project_type_id, category, kind, geometry, material_id, thumbnail_url, triangle_count, tags, is_system, is_active, sort_order, source, review_status, created_by, bbox, anchors, metrics) values ($1,$2::uuid,$3,'composite',$4::jsonb,null,$5,$6,'{}'::text[],false,true,0,'editor','pending',$7::uuid,$8::jsonb,$9::jsonb,$10::jsonb) returning id::text`,
		key, input.ProjectTypeID, input.Category, string(input.Geometry), input.ThumbnailURL, parsed.Triangles, input.OwnerID, string(bbox), string(anchors), string(metrics)).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, s.pool, "asset_preset", id, input.Name, input.Description, true); err != nil {
		return nil, err
	}
	return s.FindAssetByID(ctx, id, displayLocale)
}

func (s *PGStore) ListUserAssets(ctx context.Context, ownerID string, query UserAssetQuery, displayLocale string) ([]AssetPresetView, int, error) {
	args := []any{ownerID}
	conditions := []string{"created_by::text = $1"}
	if query.ProjectTypeID != "" {
		args = append(args, query.ProjectTypeID)
		conditions = append(conditions, fmt.Sprintf("project_type_id::text = $%d", len(args)))
	}
	if query.ReviewStatus != "" {
		args = append(args, query.ReviewStatus)
		conditions = append(conditions, fmt.Sprintf("review_status = $%d", len(args)))
	}
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from asset_presets"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by created_at desc limit $%d offset $%d`, assetSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]AssetPresetView, 0)
	for rows.Next() {
		view, err := scanAsset(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	items, err = s.decorateAssets(ctx, items, displayLocale)
	return items, total, err
}

const adminProjectSelect = `select p.id::text, p.name, p.description, p.owner_id::text, u.email, u.display_name, p.project_type_id::text, pt.code, coalesce((select pt_name.name from project_type_translations pt_name where pt_name.project_type_id = pt.id and pt_name.locale = (select code from languages where is_default = true limit 1)), pt.code), p.status, p.visibility, p.slug, p.thumbnail_url, p.revision, p.featured, p.featured_sort, p.published_at, p.last_saved_at, p.created_at, p.updated_at from projects p inner join users u on u.id = p.owner_id inner join project_types pt on pt.id = p.project_type_id`

func scanAdminProject(row scanner) (*AdminProjectView, error) {
	var view AdminProjectView
	var publishedAt, lastSavedAt *time.Time
	var createdAt, updatedAt time.Time
	if err := row.Scan(&view.ID, &view.Name, &view.Description, &view.OwnerID, &view.OwnerEmail, &view.OwnerDisplayName, &view.ProjectTypeID, &view.ProjectTypeCode, &view.ProjectTypeName, &view.Status, &view.Visibility, &view.Slug, &view.ThumbnailURL, &view.Revision, &view.Featured, &view.FeaturedSort, &publishedAt, &lastSavedAt, &createdAt, &updatedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.PublishedAt, view.LastSavedAt = isoTimePtr(publishedAt), isoTimePtr(lastSavedAt)
	view.CreatedAt, view.UpdatedAt = isoTime(createdAt), isoTime(updatedAt)
	return &view, nil
}

func (s *PGStore) ListAdminProjects(ctx context.Context, query AdminProjectQuery, displayLocale string) ([]AdminProjectView, int, error) {
	conditions, args := []string{"p.deleted_at is null"}, []any{}
	if query.Q != "" {
		args = append(args, "%"+query.Q+"%")
		conditions = append(conditions, fmt.Sprintf(`(p.name ilike $%d or p.slug ilike $%d or u.email ilike $%d or u.display_name ilike $%d)`, len(args), len(args), len(args), len(args)))
	}
	if query.Owner != "" {
		args = append(args, "%"+query.Owner+"%")
		conditions = append(conditions, fmt.Sprintf(`(u.email ilike $%d or u.display_name ilike $%d)`, len(args), len(args)))
	}
	if query.Status != "" && query.Status != "all" {
		args = append(args, query.Status)
		conditions = append(conditions, fmt.Sprintf("p.status = $%d", len(args)))
	}
	if query.Visibility != "" && query.Visibility != "all" {
		args = append(args, query.Visibility)
		conditions = append(conditions, fmt.Sprintf("p.visibility = $%d", len(args)))
	}
	if query.ProjectTypeID != "" {
		args = append(args, query.ProjectTypeID)
		conditions = append(conditions, fmt.Sprintf("p.project_type_id::text = $%d", len(args)))
	}
	if query.Featured == "true" {
		conditions = append(conditions, "p.featured = true")
	} else if query.Featured == "false" {
		conditions = append(conditions, "p.featured = false")
	}
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from projects p inner join users u on u.id = p.owner_id"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by p.updated_at desc limit $%d offset $%d`, adminProjectSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]AdminProjectView, 0)
	ids := make([]string, 0)
	seen := make(map[string]bool)
	for rows.Next() {
		view, err := scanAdminProject(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
		if !seen[view.ProjectTypeID] {
			seen[view.ProjectTypeID] = true
			ids = append(ids, view.ProjectTypeID)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	translations, err := loadDisplayTranslations(ctx, s.pool, "project_type", ids, displayLocale)
	if err != nil {
		return nil, 0, err
	}
	for index := range items {
		if record, ok := translations[items[index].ProjectTypeID]; ok && record.Name != "" && record.Name != items[index].ProjectTypeID {
			items[index].ProjectTypeName = record.Name
		}
	}
	return items, total, nil
}

func (s *PGStore) FindAdminProjectByID(ctx context.Context, id string) (*AdminProjectView, error) {
	return scanAdminProject(s.pool.QueryRow(ctx, adminProjectSelect+` where p.id::text = $1 and p.deleted_at is null limit 1`, id))
}

func (s *PGStore) UnpublishAdminProject(ctx context.Context, id string) (*AdminProjectView, error) {
	if _, err := s.pool.Exec(ctx, `update projects set status = 'archived', visibility = 'private', updated_at = now() where id::text = $1`, id); err != nil {
		return nil, err
	}
	return s.FindAdminProjectByID(ctx, id)
}

func (s *PGStore) UpdateFeaturedProject(ctx context.Context, id string, patch FeaturedPatch) (*AdminProjectView, error) {
	var status string
	var deletedAt *time.Time
	if err := s.pool.QueryRow(ctx, `select status, deleted_at from projects where id::text = $1 limit 1`, id).Scan(&status, &deletedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	if deletedAt != nil {
		return nil, nil
	}
	sets, args := []string{}, []any{}
	if patch.Featured != nil {
		featured := *patch.Featured
		if status != "published" {
			featured = false
		}
		args = append(args, featured)
		sets = append(sets, fmt.Sprintf("featured = $%d", len(args)))
	}
	if patch.FeaturedSort != nil {
		args = append(args, *patch.FeaturedSort)
		sets = append(sets, fmt.Sprintf("featured_sort = $%d", len(args)))
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := s.pool.Exec(ctx, fmt.Sprintf(`update projects set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	return s.FindAdminProjectByID(ctx, id)
}

func (s *PGStore) ShowcaseStats(ctx context.Context) (*ShowcaseStats, error) {
	var stats ShowcaseStats
	err := s.pool.QueryRow(ctx, `select (select count(*)::int from audit_logs where action = 'showcase_share_view'), (select count(*)::int from audit_logs where action = 'showcase_share_view' and created_at > now() - interval '30 days'), (select count(*)::int from audit_logs where action = 'showcase_share_view' and created_at > now() - interval '7 days'), (select count(*)::int from project_shares where revoked_at is null and (expires_at is null or expires_at > now())), (select count(distinct target_id)::int from audit_logs where action = 'showcase_share_view')`).Scan(&stats.Total, &stats.Day30, &stats.Day7, &stats.ShareOpenCount, &stats.UniqueSharers)
	if err != nil {
		return nil, err
	}
	return &stats, nil
}
