package projects

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func modelManifestFromRow(id, projectID, name, format, path string, bytes int64, triangles, vertices, meshes int, createdAt *time.Time) *ModelManifest {
	var created *string
	if createdAt != nil {
		created = isoPointer(createdAt)
	}
	return &ModelManifest{ID: id, ProjectID: &projectID, Scope: "project", Name: name, Format: format, Path: path, Bytes: bytes, TriangleCount: triangles, VertexCount: vertices, MeshCount: meshes, CreatedAt: created}
}

func (s *PGStore) RecordModel(ctx context.Context, input RecordModelInput) (*ModelManifest, error) {
	var id string
	var createdAt time.Time
	err := s.pool.QueryRow(ctx, `insert into project_models (project_id, owner_id, name, format, path, bytes, triangle_count, vertex_count, mesh_count) values ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9) returning id::text, created_at`, input.ProjectID, input.OwnerID, input.Name, input.Format, input.Path, input.Bytes, input.TriangleCount, input.VertexCount, input.MeshCount).Scan(&id, &createdAt)
	if err != nil {
		return nil, err
	}
	return modelManifestFromRow(id, input.ProjectID, input.Name, input.Format, input.Path, input.Bytes, input.TriangleCount, input.VertexCount, input.MeshCount, &createdAt), nil
}

func (s *PGStore) ModelUsage(ctx context.Context, projectID string) (Usage, error) {
	usage := Usage{MaxFiles: 50, MaxBytes: 100 * 1024 * 1024}
	err := s.pool.QueryRow(ctx, `select count(*)::int, coalesce(sum(bytes),0)::bigint from project_models where project_id::text = $1`, projectID).Scan(&usage.Count, &usage.Bytes)
	return usage, err
}

func (s *PGStore) ProjectModelCatalog(ctx context.Context, projectID string) (*ModelCatalog, error) {
	rows, err := s.pool.Query(ctx, `select id::text, bytes, triangle_count, mesh_count from project_models where project_id::text = $1`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	catalog := &ModelCatalog{Models: map[string]ModelInfo{}}
	for rows.Next() {
		var id string
		var info ModelInfo
		if err := rows.Scan(&id, &info.Bytes, &info.TriangleCount, &info.MeshCount); err != nil {
			return nil, err
		}
		catalog.Models[id] = info
		catalog.Files++
		catalog.Bytes += info.Bytes
	}
	return catalog, rows.Err()
}

func (s *PGStore) ListAdminModels(ctx context.Context, query AdminModelQuery) ([]AdminModel, int, error) {
	conditions, args := []string{}, []any{}
	add := func(condition string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(condition, len(args)))
	}
	if query.Q != "" {
		add(`(p.name ilike $%d or p.id::text ilike $%d or u.email ilike $%d or m.name ilike $%d)`, "%"+query.Q+"%")
	}
	if query.ProjectID != "" {
		add(`m.project_id::text = $%d`, query.ProjectID)
	}
	if query.Format != "" && query.Format != "all" {
		add(`m.format = $%d`, query.Format)
	}
	if query.Status != "" && query.Status != "all" {
		add(`m.status = $%d`, query.Status)
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	var total int
	if err := s.pool.QueryRow(ctx, `select count(*)::int from project_models m join projects p on p.id = m.project_id join users u on u.id = m.owner_id`+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`select m.id::text, m.project_id::text, p.name, p.deleted_at is null, m.owner_id::text, u.email, m.name, m.format, m.status, m.bytes, m.triangle_count, m.vertex_count, m.mesh_count, m.path, m.created_at from project_models m join projects p on p.id = m.project_id join users u on u.id = m.owner_id%s order by m.created_at desc limit $%d offset $%d`, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]AdminModel, 0)
	for rows.Next() {
		var item AdminModel
		var createdAt *time.Time
		if err := rows.Scan(&item.ID, &item.ProjectID, &item.ProjectName, &item.ProjectLocatable, &item.OwnerID, &item.OwnerEmail, &item.Name, &item.Format, &item.Status, &item.Bytes, &item.TriangleCount, &item.VertexCount, &item.MeshCount, &item.StoragePath, &createdAt); err != nil {
			return nil, 0, err
		}
		item.CreatedAt = isoPointer(createdAt)
		items = append(items, item)
	}
	return items, total, rows.Err()
}

// DeleteAdminModel 删除导入模型台账并返回被删记录的关键信息（用于清理存储与审计）。
func (s *PGStore) DeleteAdminModel(ctx context.Context, id string) (*AdminModel, error) {
	var item AdminModel
	err := s.pool.QueryRow(ctx, `delete from project_models where id::text = $1 returning id::text, project_id::text, name, path`, id).Scan(&item.ID, &item.ProjectID, &item.Name, &item.StoragePath)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &item, nil
}

const assetModelSelect = `select id::text, key, name, format, path, bytes, triangle_count, vertex_count, mesh_count, manifest, thumbnail_url, license, license_url, vendor, is_active, created_by::text, created_at, updated_at from asset_models`

func scanAssetModel(row interface{ Scan(...any) error }) (*AssetModel, error) {
	var item AssetModel
	var manifest json.RawMessage
	var createdAt, updatedAt time.Time
	if err := row.Scan(&item.ID, &item.Key, &item.Name, &item.Format, &item.Path, &item.Bytes, &item.TriangleCount, &item.VertexCount, &item.MeshCount, &manifest, &item.ThumbnailURL, &item.License, &item.LicenseURL, &item.Vendor, &item.IsActive, &item.CreatedBy, &createdAt, &updatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if len(manifest) == 0 || string(manifest) == "null" {
		manifest = json.RawMessage(`{"format":"glb","triangleCount":0,"vertexCount":0,"meshCount":0,"nodes":[]}`)
	}
	item.Manifest = manifest
	item.CreatedAt, item.UpdatedAt = iso(createdAt), iso(updatedAt)
	return &item, nil
}

func (s *PGStore) FindAssetModel(ctx context.Context, id string) (*AssetModel, error) {
	return scanAssetModel(s.pool.QueryRow(ctx, assetModelSelect+` where id::text = $1 limit 1`, id))
}

func (s *PGStore) FindAssetModelByKey(ctx context.Context, key string) (*AssetModel, error) {
	return scanAssetModel(s.pool.QueryRow(ctx, assetModelSelect+` where key = $1 limit 1`, key))
}

func (s *PGStore) FindAssetModelManifest(ctx context.Context, id string) (*ModelManifest, error) {
	item, err := s.FindAssetModel(ctx, id)
	if err != nil || item == nil || !item.IsActive {
		return nil, err
	}
	return &ModelManifest{ID: item.ID, ProjectID: nil, Scope: "asset", Name: item.Name, Format: item.Format, Path: item.Path, Bytes: item.Bytes, TriangleCount: item.TriangleCount, VertexCount: item.VertexCount, MeshCount: item.MeshCount, Manifest: item.Manifest}, nil
}

func (s *PGStore) ListAssetModels(ctx context.Context, query AssetModelQuery) ([]AssetModel, int, error) {
	conditions, args := []string{}, []any{}
	add := func(condition string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(condition, len(args)))
	}
	if query.Q != "" {
		add(`(key ilike $%d or name ilike $%d)`, "%"+query.Q+"%")
	}
	if query.Format != "" && query.Format != "all" {
		add(`format = $%d`, query.Format)
	}
	if query.Status == "active" {
		conditions = append(conditions, `is_active = true`)
	} else if query.Status == "inactive" {
		conditions = append(conditions, `is_active = false`)
	}
	where := ""
	if len(conditions) > 0 {
		where = " where " + strings.Join(conditions, " and ")
	}
	var total int
	if err := s.pool.QueryRow(ctx, `select count(*)::int from asset_models`+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by created_at desc, key limit $%d offset $%d`, assetModelSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]AssetModel, 0)
	for rows.Next() {
		item, err := scanAssetModel(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *item)
	}
	return items, total, rows.Err()
}

func (s *PGStore) RecordAssetModel(ctx context.Context, input RecordAssetModelInput) (*AssetModel, error) {
	var id string
	err := s.pool.QueryRow(ctx, `insert into asset_models (key, name, format, path, bytes, triangle_count, vertex_count, mesh_count, manifest, license, license_url, vendor, is_active, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14::uuid) returning id::text`, input.Key, input.Name, input.Format, input.Path, input.Bytes, input.TriangleCount, input.VertexCount, input.MeshCount, string(input.Manifest), input.License, input.LicenseURL, input.Vendor, input.IsActive, input.CreatedBy).Scan(&id)
	if err != nil {
		return nil, err
	}
	return s.FindAssetModel(ctx, id)
}

func (s *PGStore) UpdateAssetModel(ctx context.Context, id string, patch AssetModelPatch) (*AssetModel, error) {
	sets, args := []string{`updated_at = now()`}, []any{}
	add := func(column string, value any) {
		args = append(args, value)
		sets = append(sets, fmt.Sprintf(`%s = $%d`, column, len(args)))
	}
	if patch.Key != nil {
		add("key", *patch.Key)
	}
	if patch.Name != nil {
		add("name", *patch.Name)
	}
	if patch.LicenseSet {
		add("license", patch.License)
	}
	if patch.LicenseURLSet {
		add("license_url", patch.LicenseURL)
	}
	if patch.VendorSet {
		add("vendor", patch.Vendor)
	}
	if patch.ThumbnailURLSet {
		add("thumbnail_url", patch.ThumbnailURL)
	}
	if patch.IsActive != nil {
		add("is_active", *patch.IsActive)
	}
	args = append(args, id)
	result, err := s.pool.Exec(ctx, fmt.Sprintf(`update asset_models set %s where id::text = $%d`, strings.Join(sets, ", "), len(args)), args...)
	if err != nil || result.RowsAffected() == 0 {
		return nil, err
	}
	return s.FindAssetModel(ctx, id)
}

func (s *PGStore) RemoveAssetModel(ctx context.Context, id string) error {
	_, err := s.pool.Exec(ctx, `delete from asset_models where id::text = $1`, id)
	return err
}
