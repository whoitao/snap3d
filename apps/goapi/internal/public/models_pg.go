package public

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *PGStore) FindAssetModelByID(ctx context.Context, id string) (*ModelManifest, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	uuid, err := uuidParam(id)
	if err != nil {
		return nil, err
	}
	var model ModelManifest
	var active bool
	var createdAt time.Time
	var manifest json.RawMessage
	err = s.pool.QueryRow(ctx, `select id::text, name, format, path, bytes, triangle_count, vertex_count, mesh_count, manifest, is_active, created_at from asset_models where id = $1 limit 1`, uuid).Scan(&model.ID, &model.Name, &model.Format, &model.Path, &model.Bytes, &model.TriangleCount, &model.VertexCount, &model.MeshCount, &manifest, &active, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !active {
		return nil, nil
	}
	model.Scope = "asset"
	model.Manifest = normalizeAssetModelManifest(manifest)
	model.CreatedAt = isoTimePtr(&createdAt)
	return &model, nil
}

func (s *PGStore) FindProjectModelByID(ctx context.Context, id string) (*ModelManifest, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	uuid, err := uuidParam(id)
	if err != nil {
		return nil, err
	}
	var model ModelManifest
	var projectID string
	var createdAt *time.Time
	err = s.pool.QueryRow(ctx, `select id::text, project_id::text, name, format, path, bytes, triangle_count, vertex_count, mesh_count, created_at from project_models where id = $1 limit 1`, uuid).Scan(&model.ID, &projectID, &model.Name, &model.Format, &model.Path, &model.Bytes, &model.TriangleCount, &model.VertexCount, &model.MeshCount, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	model.ProjectID = &projectID
	model.Scope = "project"
	model.CreatedAt = isoTimePtr(createdAt)
	return &model, nil
}
