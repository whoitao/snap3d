package projects

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

const versionSelect = `select v.id::text, v.version, v.label, v.thumbnail_url, v.created_by::text, v.created_at, v.scene, u.display_name from project_versions v left join users u on u.id = v.created_by`

const versionSummarySelect = `select v.id::text, v.version, v.label, v.thumbnail_url, v.created_by::text, v.created_at, u.display_name, v.node_count, v.triangle_count, v.byte_size from project_versions v left join users u on u.id = v.created_by`

type versionScanner interface{ Scan(...any) error }

func scanVersionSummary(row versionScanner) (*VersionSummary, error) {
	var summary VersionSummary
	var createdAt time.Time
	if err := row.Scan(&summary.ID, &summary.Version, &summary.Label, &summary.ThumbnailURL, &summary.CreatedBy, &createdAt, &summary.AuthorName, &summary.NodeCount, &summary.TriangleCount, &summary.ByteSize); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	summary.CreatedAt = iso(createdAt)
	summary.ThumbnailURL = cacheBust(summary.ThumbnailURL, summary.Version)
	return &summary, nil
}

func scanVersion(row versionScanner) (*Version, error) {
	var version Version
	var raw json.RawMessage
	var createdAt time.Time
	if err := row.Scan(&version.ID, &version.Version, &version.Label, &version.ThumbnailURL, &version.CreatedBy, &createdAt, &raw, &version.AuthorName); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if len(raw) == 0 || string(raw) == "null" {
		raw = json.RawMessage(`{}`)
	}
	version.Scene = raw
	version.CreatedAt = iso(createdAt)
	version.NodeCount, version.TriangleCount, version.ByteSize = sceneMetrics(raw)
	version.ThumbnailURL = cacheBust(version.ThumbnailURL, version.Version)
	version.SchemaVersion = schemaVersion(raw)
	return &version, nil
}

func (s *PGStore) ListVersions(ctx context.Context, id string, page, limit int) ([]VersionSummary, int, error) {
	var total int
	if err := s.pool.QueryRow(ctx, `select count(*)::int from project_versions where project_id::text = $1`, id).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, versionSummarySelect+` where v.project_id::text = $1 order by v.version desc limit $2 offset $3`, id, limit, (page-1)*limit)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]VersionSummary, 0)
	for rows.Next() {
		summary, err := scanVersionSummary(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *summary)
	}
	return items, total, rows.Err()
}

func (s *PGStore) FindVersion(ctx context.Context, id, versionID string) (*Version, error) {
	return scanVersion(s.pool.QueryRow(ctx, versionSelect+` where v.id::text = $1 and v.project_id::text = $2 limit 1`, versionID, id))
}

func (s *PGStore) DeleteVersion(ctx context.Context, id, ownerID, versionID string) (bool, error) {
	owned, err := s.owned(ctx, id, ownerID)
	if err != nil || !owned {
		return false, err
	}
	result, err := s.pool.Exec(ctx, `delete from project_versions where id::text = $1 and project_id::text = $2`, versionID, id)
	return result.RowsAffected() > 0, err
}

func (s *PGStore) RestoreVersion(ctx context.Context, id, ownerID, versionID string, input RestoreInput) (RestoreResult, error) {
	owned, err := s.owned(ctx, id, ownerID)
	if err != nil || !owned {
		return RestoreResult{Reason: "not_found"}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return RestoreResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var sourceVersion int
	var sourceThumbnail *string
	err = tx.QueryRow(ctx, `select version, thumbnail_url from project_versions where id::text = $1 and project_id::text = $2 limit 1`, versionID, id).Scan(&sourceVersion, &sourceThumbnail)
	if errors.Is(err, pgx.ErrNoRows) {
		return RestoreResult{Reason: "version_not_found"}, nil
	}
	if err != nil {
		return RestoreResult{}, err
	}
	result, err := tx.Exec(ctx, `update projects set scene = $1::jsonb, schema_version = $2, thumbnail_url = $3, last_saved_at = now(), updated_at = now(), revision = revision + 1 where id::text = $4 and owner_id::text = $5 and revision = $6 and deleted_at is null`, string(input.Scene), input.SchemaVersion, sourceThumbnail, id, ownerID, input.ExpectedRevision)
	if err != nil {
		return RestoreResult{}, err
	}
	if result.RowsAffected() == 0 {
		return RestoreResult{Reason: "revision_mismatch"}, nil
	}
	var next int
	if err := tx.QueryRow(ctx, `select coalesce(max(version),0)::int + 1 from project_versions where project_id::text = $1`, id).Scan(&next); err != nil {
		return RestoreResult{}, err
	}
	nodes, triangles, bytes := sceneMetrics(input.Scene)
	var snapshotID string
	var createdAt time.Time
	if err := tx.QueryRow(ctx, `insert into project_versions (project_id, version, scene, label, thumbnail_url, created_by, node_count, triangle_count, byte_size) values ($1::uuid,$2,$3::jsonb,$4,$5,$6::uuid,$7,$8,$9) returning id::text, created_at`, id, next, string(input.Scene), fmt.Sprintf("恢复自 v%d", sourceVersion), sourceThumbnail, ownerID, nodes, triangles, bytes).Scan(&snapshotID, &createdAt); err != nil {
		return RestoreResult{}, err
	}
	summary := &VersionSummary{ID: snapshotID, Version: next, Label: pointerString(fmt.Sprintf("恢复自 v%d", sourceVersion)), CreatedBy: &ownerID, AuthorName: input.AuthorName, CreatedAt: iso(createdAt), NodeCount: nodes, TriangleCount: triangles, ByteSize: bytes, ThumbnailURL: cacheBust(sourceThumbnail, next)}
	if err := tx.Commit(ctx); err != nil {
		return RestoreResult{}, err
	}
	meta, err := s.FindMeta(ctx, id, ownerID)
	if err != nil || meta == nil {
		return RestoreResult{Reason: "not_found"}, err
	}
	project := &Project{ProjectSummary: meta.ProjectSummary, OwnerID: meta.OwnerID, SchemaVersion: input.SchemaVersion, Scene: input.Scene}
	if err := s.fillMaterialTextures(ctx, project); err != nil {
		return RestoreResult{}, err
	}
	return RestoreResult{Project: project, Version: summary}, nil
}

func pointerString(value string) *string { return &value }
