package content

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type scanner interface {
	Scan(dest ...any) error
}

const assetSelect = `select id::text, key, project_type_id::text, category, kind, geometry, material_id::text, thumbnail_url, triangle_count, family_key, variant_params, tags, is_system, is_active, sort_order, source, review_status, created_by::text, review_note, reviewed_by::text, reviewed_at, bbox, anchors, metrics, created_at, updated_at from asset_presets`

func scanAsset(row scanner) (*AssetPresetView, error) {
	var view AssetPresetView
	var geometry, variantParams, bbox, anchors, metrics []byte
	var tags []string
	var reviewedAt, createdAt, updatedAt *time.Time
	err := row.Scan(&view.ID, &view.Key, &view.ProjectTypeID, &view.Category, &view.Kind, &geometry, &view.MaterialID, &view.ThumbnailURL, &view.TriangleCount, &view.FamilyKey, &variantParams, &tags, &view.IsSystem, &view.IsActive, &view.SortOrder, &view.Source, &view.ReviewStatus, &view.CreatedBy, &view.ReviewNote, &view.ReviewedBy, &reviewedAt, &bbox, &anchors, &metrics, &createdAt, &updatedAt)
	if err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	_, view.Geometry = parseStoredGeometry(geometry)
	view.VariantParams = rawOrEmpty(variantParams, `{}`)
	view.BBox, view.Anchors, view.Metrics = rawOrEmpty(bbox, `null`), rawOrEmpty(anchors, `null`), rawOrEmpty(metrics, `null`)
	view.Tags = append([]string{}, tags...)
	view.ReviewedAt = isoTimePtr(reviewedAt)
	if createdAt != nil {
		view.CreatedAt = isoTime(*createdAt)
	}
	if updatedAt != nil {
		view.UpdatedAt = isoTime(*updatedAt)
	}
	return &view, nil
}

func (s *PGStore) decorateAssets(ctx context.Context, items []AssetPresetView, locale string) ([]AssetPresetView, error) {
	ids := make([]string, len(items))
	for index := range items {
		ids[index] = items[index].ID
	}
	stats, err := loadTranslationStats(ctx, s.pool, "asset_preset", ids)
	if err != nil {
		return nil, err
	}
	names, err := loadDisplayTranslations(ctx, s.pool, "asset_preset", ids, locale)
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

func (s *PGStore) ListAssets(ctx context.Context, query AssetQuery, displayLocale string) ([]AssetPresetView, int, error) {
	conditions, args := []string{}, []any{}
	if query.Q != "" {
		args = append(args, "%"+query.Q+"%")
		conditions = append(conditions, fmt.Sprintf(`(key ilike $%d or exists (select 1 from asset_preset_translations t where t.asset_preset_id = asset_presets.id and t.name ilike $%d))`, len(args), len(args)))
	}
	if query.ProjectTypeID != "" {
		args = append(args, query.ProjectTypeID)
		conditions = append(conditions, fmt.Sprintf("project_type_id::text = $%d", len(args)))
	}
	if query.Category != "" {
		args = append(args, query.Category)
		conditions = append(conditions, fmt.Sprintf("category = $%d", len(args)))
	}
	if query.Kind != "" {
		args = append(args, query.Kind)
		conditions = append(conditions, fmt.Sprintf("kind = $%d", len(args)))
	}
	if query.FamilyKey != "" {
		args = append(args, query.FamilyKey)
		conditions = append(conditions, fmt.Sprintf("family_key = $%d", len(args)))
	}
	if query.Status == "active" {
		conditions = append(conditions, "is_active = true")
	} else if query.Status == "inactive" {
		conditions = append(conditions, "is_active = false")
	}
	if query.ReviewStatus != "" {
		args = append(args, query.ReviewStatus)
		conditions = append(conditions, fmt.Sprintf("review_status = $%d", len(args)))
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from asset_presets"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by sort_order, key limit $%d offset $%d`, assetSelect, where, len(args)-1, len(args)), args...)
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

func (s *PGStore) FindAssetByID(ctx context.Context, id, displayLocale string) (*AssetPresetView, error) {
	view, err := scanAsset(s.pool.QueryRow(ctx, assetSelect+` where id::text = $1 limit 1`, id))
	if err != nil || view == nil {
		return nil, err
	}
	items, err := s.decorateAssets(ctx, []AssetPresetView{*view}, displayLocale)
	if err != nil || len(items) == 0 {
		return nil, err
	}
	return &items[0], nil
}

func (s *PGStore) FindAssetByKey(ctx context.Context, key string) (*AssetPresetView, error) {
	return scanAsset(s.pool.QueryRow(ctx, assetSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) CreateAsset(ctx context.Context, input AssetInput, displayLocale string) (*AssetPresetView, error) {
	geometry, _ := ParseGeometry(decodeRawValue(input.Geometry))
	material, err := materialParamsRaw(ctx, s.pool, input.MaterialID)
	if err != nil {
		return nil, err
	}
	bbox, anchors, metrics := computeAssetMeta(geometry, material)
	triangleCount := 0
	var parsed struct {
		Triangles int `json:"triangles"`
	}
	_ = json.Unmarshal(metrics, &parsed)
	triangleCount = parsed.Triangles
	if input.TriangleCount != nil {
		triangleCount = *input.TriangleCount
	}
	var id string
	err = s.pool.QueryRow(ctx, `insert into asset_presets (key, project_type_id, category, kind, geometry, material_id, thumbnail_url, triangle_count, family_key, variant_params, tags, is_system, is_active, sort_order, source, review_status, bbox, anchors, metrics) values ($1,$2::uuid,$3,$4,$5::jsonb,$6::uuid,$7,$8,$9,$10::jsonb,$11::text[],true,$12,$13,'manual','approved',$14::jsonb,$15::jsonb,$16::jsonb) returning id::text`,
		input.Key, input.ProjectTypeID, input.Category, input.Kind, string(input.Geometry), input.MaterialID, input.ThumbnailURL, triangleCount, input.FamilyKey, string(input.VariantParams), input.Tags, input.IsActive, input.SortOrder, string(bbox), string(anchors), string(metrics)).Scan(&id)
	if err != nil {
		return nil, err
	}
	if err := syncDefaultTranslation(ctx, s.pool, "asset_preset", id, input.Name, nil, false); err != nil {
		return nil, err
	}
	return s.FindAssetByID(ctx, id, displayLocale)
}

func (s *PGStore) UpdateAsset(ctx context.Context, id string, patch AssetPatch, displayLocale, reviewerID string) (*AssetPresetView, error) {
	existing, err := s.FindAssetByID(ctx, id, displayLocale)
	if err != nil || existing == nil {
		return nil, err
	}
	sets, args := []string{}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf("%s = $%d", column, len(args)))
	}
	addJSON := func(column string, value json.RawMessage) {
		args = append(args, string(value))
		sets = append(sets, fmt.Sprintf("%s = $%d::jsonb", column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.ProjectTypeIDSet {
		args = append(args, patch.ProjectTypeID)
		sets = append(sets, fmt.Sprintf("project_type_id = $%d::uuid", len(args)))
	}
	if patch.Category != nil {
		add("category", *patch.Category)
	}
	if patch.Kind != nil {
		add("kind", *patch.Kind)
	}
	if patch.GeometrySet {
		addJSON("geometry", patch.Geometry)
	}
	if patch.MaterialIDSet {
		args = append(args, patch.MaterialID)
		sets = append(sets, fmt.Sprintf("material_id = $%d::uuid", len(args)))
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.TriangleCountSet {
		add("triangle_count", patch.TriangleCount)
	}
	if patch.FamilyKeySet {
		add("family_key", patch.FamilyKey)
	}
	if patch.VariantParamsSet {
		addJSON("variant_params", patch.VariantParams)
	}
	if patch.TagsSet {
		args = append(args, patch.Tags)
		sets = append(sets, fmt.Sprintf("tags = $%d::text[]", len(args)))
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	if patch.SortOrder != nil {
		add("sort_order", *patch.SortOrder)
	}
	if patch.ReviewStatus != nil {
		add("review_status", *patch.ReviewStatus)
		add("review_note", patch.ReviewNote)
		add("reviewed_by", reviewerID)
		sets = append(sets, "reviewed_at = now()")
		if *patch.ReviewStatus == "rejected" {
			sets = append(sets, "is_active = false")
		}
	}
	if patch.GeometrySet || patch.MaterialIDSet {
		geometryRaw := existing.Geometry
		if patch.GeometrySet {
			geometryRaw = patch.Geometry
		}
		materialID := existing.MaterialID
		if patch.MaterialIDSet {
			materialID = patch.MaterialID
		}
		geometry, _ := ParseGeometry(decodeRawValue(geometryRaw))
		material, err := materialParamsRaw(ctx, s.pool, materialID)
		if err != nil {
			return nil, err
		}
		bbox, anchors, metrics := computeAssetMeta(geometry, material)
		addJSON("bbox", bbox)
		addJSON("anchors", anchors)
		addJSON("metrics", metrics)
		if !patch.TriangleCountSet {
			var parsed struct {
				Triangles int `json:"triangles"`
			}
			_ = json.Unmarshal(metrics, &parsed)
			add("triangle_count", parsed.Triangles)
		}
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	if _, err := s.pool.Exec(ctx, fmt.Sprintf(`update asset_presets set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...); err != nil {
		return nil, err
	}
	if patch.Name != nil {
		if err := syncDefaultTranslation(ctx, s.pool, "asset_preset", id, *patch.Name, nil, false); err != nil {
			return nil, err
		}
	}
	return s.FindAssetByID(ctx, id, displayLocale)
}

// Ensure pgx.Rows satisfies scanner at compile time.
var _ scanner = (pgx.Rows)(nil)
