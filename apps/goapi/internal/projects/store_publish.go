package projects

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

func randomHex(size int) (string, error) {
	value := make([]byte, size)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return hex.EncodeToString(value), nil
}

func shareToken() (string, error) {
	value := make([]byte, 24)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(value), nil
}

func slugBase(name string) string {
	name = strings.ToLower(name)
	var result strings.Builder
	separator := false
	for _, char := range name {
		if (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') {
			if separator && result.Len() > 0 {
				result.WriteByte('-')
			}
			separator = false
			result.WriteRune(char)
		} else {
			separator = true
		}
		if result.Len() >= 48 {
			break
		}
	}
	value := strings.Trim(result.String(), "-")
	if len(value) > 48 {
		value = strings.TrimRight(value[:48], "-")
	}
	if value == "" {
		return "scene"
	}
	return value
}

func scanShare(row interface{ Scan(...any) error }) (Share, error) {
	var share Share
	var expiresAt, revokedAt *time.Time
	var createdAt time.Time
	if err := row.Scan(&share.ID, &share.Token, &share.Mode, &expiresAt, &revokedAt, &createdAt, &share.AllowMultiplayer, &share.MaxPlayers); err != nil {
		return share, err
	}
	share.URL = "/share/" + share.Token
	share.ExpiresAt, share.RevokedAt, share.CreatedAt = isoPointer(expiresAt), isoPointer(revokedAt), iso(createdAt)
	return share, nil
}

const shareColumns = `id::text, token, mode, expires_at, revoked_at, created_at, allow_multiplayer, max_players`

func (s *PGStore) Publish(ctx context.Context, existing *Project, ownerID, visibility string, thumbnailURL *string, thumbnailSet bool) (*ProjectSummary, error) {
	if existing == nil {
		return nil, nil
	}
	id := existing.ID
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var version int
	var versionID string
	var versionThumbnail *string
	if thumbnailSet {
		versionThumbnail = thumbnailURL
	}
	if err := tx.QueryRow(ctx, `select coalesce(max(version),0)::int + 1 from project_versions where project_id::text = $1`, id).Scan(&version); err != nil {
		return nil, err
	}
	nodes, triangles, bytes := sceneMetrics(existing.Scene)
	if err := tx.QueryRow(ctx, `insert into project_versions (project_id, version, scene, label, thumbnail_url, created_by, node_count, triangle_count, byte_size) values ($1::uuid,$2,$3::jsonb,$4,$5,$6::uuid,$7,$8,$9) returning id::text`, id, version, string(existing.Scene), fmt.Sprintf("发布 v%d", version), versionThumbnail, ownerID, nodes, triangles, bytes).Scan(&versionID); err != nil {
		return nil, err
	}
	slug := ""
	for range 8 {
		suffix, err := randomHex(3)
		if err != nil {
			return nil, err
		}
		candidate := slugBase(existing.Name) + "-" + suffix
		var conflict string
		err = tx.QueryRow(ctx, `select id::text from projects where slug = $1 limit 1`, candidate).Scan(&conflict)
		if errors.Is(err, pgx.ErrNoRows) {
			slug = candidate
			break
		}
		if err != nil {
			return nil, err
		}
	}
	if slug == "" {
		suffix, err := randomHex(6)
		if err != nil {
			return nil, err
		}
		slug = "scene-" + suffix
	}
	thumbnailSQL := ""
	args := []any{id, ownerID, visibility, slug, versionID}
	if thumbnailSet {
		thumbnailSQL = ", thumbnail_url = $6"
		args = append(args, thumbnailURL)
	}
	result, err := tx.Exec(ctx, `update projects set status = 'published', visibility = $3, slug = $4`+thumbnailSQL+`, published_version_id = $5::uuid, published_at = now(), updated_at = now() where id::text = $1 and owner_id::text = $2 and deleted_at is null`, args...)
	if err != nil {
		return nil, err
	}
	if result.RowsAffected() == 0 {
		return nil, nil
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	meta, err := s.FindMeta(ctx, id, ownerID)
	if err != nil || meta == nil {
		return nil, err
	}
	return &meta.ProjectSummary, nil
}

func (s *PGStore) Unpublish(ctx context.Context, id, ownerID string) (*ProjectSummary, error) {
	result, err := s.pool.Exec(ctx, `update projects set status = 'archived', visibility = 'private', slug = null, published_version_id = null, published_at = null, updated_at = now() where id::text = $1 and owner_id::text = $2 and deleted_at is null`, id, ownerID)
	if err != nil || result.RowsAffected() == 0 {
		return nil, err
	}
	meta, err := s.FindMeta(ctx, id, ownerID)
	if err != nil || meta == nil {
		return nil, err
	}
	return &meta.ProjectSummary, nil
}

func (s *PGStore) owned(ctx context.Context, id, ownerID string) (bool, error) {
	var found string
	err := s.pool.QueryRow(ctx, `select id::text from projects where id::text = $1 and owner_id::text = $2 and deleted_at is null limit 1`, id, ownerID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (s *PGStore) ListShares(ctx context.Context, id, ownerID string) ([]Share, bool, error) {
	owned, err := s.owned(ctx, id, ownerID)
	if err != nil || !owned {
		return nil, false, err
	}
	rows, err := s.pool.Query(ctx, `select `+shareColumns+` from project_shares where project_id::text = $1 and revoked_at is null and (expires_at is null or expires_at > now()) order by created_at desc`, id)
	if err != nil {
		return nil, true, err
	}
	defer rows.Close()
	items := make([]Share, 0)
	for rows.Next() {
		share, err := scanShare(rows)
		if err != nil {
			return nil, true, err
		}
		items = append(items, share)
	}
	return items, true, rows.Err()
}

func (s *PGStore) CreateShare(ctx context.Context, id, ownerID string, expiresAt *time.Time) (Share, string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Share{}, "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var found string
	err = tx.QueryRow(ctx, `select id::text from projects where id::text = $1 and owner_id::text = $2 and deleted_at is null for update`, id, ownerID).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return Share{}, "not_found", nil
	}
	if err != nil {
		return Share{}, "", err
	}
	var count int
	if err := tx.QueryRow(ctx, `select count(*)::int from project_shares where project_id::text = $1 and revoked_at is null and (expires_at is null or expires_at > now())`, id).Scan(&count); err != nil {
		return Share{}, "", err
	}
	if count >= MaxActiveShares {
		return Share{}, "quota", nil
	}
	token, err := shareToken()
	if err != nil {
		return Share{}, "", err
	}
	share, err := scanShare(tx.QueryRow(ctx, `insert into project_shares (project_id, token, mode, expires_at, created_by) values ($1::uuid,$2,'view',$3,$4::uuid) returning `+shareColumns, id, token, expiresAt, ownerID))
	if err != nil {
		return Share{}, "", err
	}
	return share, "", tx.Commit(ctx)
}

func (s *PGStore) UpdateShare(ctx context.Context, id, shareID, ownerID string, patch SharePatch) (*Share, error) {
	owned, err := s.owned(ctx, id, ownerID)
	if err != nil || !owned {
		return nil, err
	}
	share, err := scanShare(s.pool.QueryRow(ctx, `update project_shares set allow_multiplayer = coalesce($3, allow_multiplayer), max_players = coalesce($4, max_players) where id::text = $1 and project_id::text = $2 and revoked_at is null and (expires_at is null or expires_at > now()) returning `+shareColumns, shareID, id, patch.AllowMultiplayer, patch.MaxPlayers))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &share, nil
}

func (s *PGStore) RevokeShare(ctx context.Context, id, shareID, ownerID string) (bool, error) {
	owned, err := s.owned(ctx, id, ownerID)
	if err != nil || !owned {
		return false, err
	}
	result, err := s.pool.Exec(ctx, `update project_shares set revoked_at = now() where id::text = $1 and project_id::text = $2 and revoked_at is null`, shareID, id)
	return result.RowsAffected() > 0, err
}

func (s *PGStore) ThumbnailReferenced(ctx context.Context, path string) (bool, error) {
	path = strings.TrimSpace(path)
	if path == "" {
		return false, nil
	}
	var count int
	err := s.pool.QueryRow(ctx, `select (exists(select 1 from project_versions where thumbnail_url = $1) or exists(select 1 from projects where thumbnail_url = $1))::int`, path).Scan(&count)
	return count > 0, err
}
