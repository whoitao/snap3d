package public

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/whoitao/snap3d/apps/goapi/internal/showcase"
)

type showcaseRow struct {
	id               string
	name             string
	description      *string
	slug             *string
	visibility       string
	status           string
	scene            json.RawMessage
	thumbnailURL     *string
	publishedAt      *time.Time
	updatedAt        time.Time
	ownerID          string
	ownerName        string
	ownerUsername    string
	typeID           string
	typeCode         string
	unit             string
	displayUnit      string
	gridSize         pgtype.Numeric
	typeConfig       json.RawMessage
	shareToken       string
	shareExpires     *time.Time
	shareRevoked     *time.Time
	allowMultiplayer bool
}

func (r *showcaseRow) scan(scanner interface{ Scan(...any) error }) error {
	return scanner.Scan(&r.shareToken, &r.shareExpires, &r.shareRevoked, &r.allowMultiplayer, &r.id, &r.name, &r.description, &r.slug, &r.visibility, &r.status, &r.scene, &r.thumbnailURL, &r.publishedAt, &r.updatedAt, &r.ownerID, &r.ownerName, &r.ownerUsername, &r.typeID, &r.typeCode, &r.unit, &r.displayUnit, &r.gridSize, &r.typeConfig)
}

const showcaseColumns = `s.token, s.expires_at, s.revoked_at, s.allow_multiplayer, p.id::text, p.name, p.description, p.slug, p.visibility, p.status, v.scene, p.thumbnail_url, p.published_at, p.updated_at, u.id::text, u.display_name, u.username, pt.id::text, pt.code, pt.unit, pt.display_unit, pt.grid_size, pt.config`

func (s *PGStore) FindPublicProjectBySlug(ctx context.Context, slug, locale string) (*PublicShowcase, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	var row showcaseRow
	err := row.scan(s.pool.QueryRow(ctx, `select '' as token, null::timestamptz as expires_at, null::timestamptz as revoked_at, false as allow_multiplayer, p.id::text, p.name, p.description, p.slug, p.visibility, p.status, v.scene, p.thumbnail_url, p.published_at, p.updated_at, u.id::text, u.display_name, u.username, pt.id::text, pt.code, pt.unit, pt.display_unit, pt.grid_size, pt.config from projects p join users u on u.id = p.owner_id join project_types pt on pt.id = p.project_type_id left join project_versions v on v.id = p.published_version_id where p.slug = $1 and p.status = 'published' and p.visibility = 'public' and p.deleted_at is null limit 1`, slug))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if row.slug == nil || *row.slug == "" {
		return nil, nil
	}
	project, err := s.toPublicShowcase(ctx, &row, locale)
	if err != nil {
		return nil, err
	}
	return project, nil
}

func (s *PGStore) GetPublicShareStatus(ctx context.Context, token string) (string, error) {
	if s.pool == nil {
		return "", errPublicStoreUnavailable
	}
	var expiresAt, revokedAt *time.Time
	var status string
	var versionID *string
	err := s.pool.QueryRow(ctx, `select s.expires_at, s.revoked_at, p.status, v.id::text from project_shares s join projects p on p.id = s.project_id left join project_versions v on v.id = p.published_version_id where s.token = $1 and p.deleted_at is null limit 1`, token).Scan(&expiresAt, &revokedAt, &status, &versionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ShareStatusMissing, nil
	}
	if err != nil {
		return "", err
	}
	if revokedAt != nil || (expiresAt != nil && !expiresAt.After(s.now())) {
		return ShareStatusRevoked, nil
	}
	if status != "published" || versionID == nil {
		return ShareStatusMissing, nil
	}
	return ShareStatusOK, nil
}

func (s *PGStore) FindShareRoomPolicy(ctx context.Context, token string) (*showcase.SharePolicy, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	var policy showcase.SharePolicy
	var expiresAt, revokedAt *time.Time
	var projectStatus string
	var versionID *string
	err := s.pool.QueryRow(ctx, `select p.id::text, p.revision, s.allow_multiplayer, s.max_players, s.expires_at, s.revoked_at, p.status, v.id::text from project_shares s join projects p on p.id = s.project_id left join project_versions v on v.id = p.published_version_id where s.token = $1 and p.deleted_at is null limit 1`, token).Scan(&policy.ProjectID, &policy.Revision, &policy.AllowMultiplayer, &policy.MaxPlayers, &expiresAt, &revokedAt, &projectStatus, &versionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return &showcase.SharePolicy{Status: showcase.ShareStatusMissing}, nil
	}
	if err != nil {
		return nil, err
	}
	policy.Status = showcase.ShareStatusOK
	if revokedAt != nil || (expiresAt != nil && !expiresAt.After(s.now())) {
		policy.Status = showcase.ShareStatusRevoked
	} else if projectStatus != "published" || versionID == nil {
		policy.Status = showcase.ShareStatusMissing
	}
	return &policy, nil
}

func (s *PGStore) FindPublicProjectByShareToken(ctx context.Context, token, locale string) (ShareLookup, error) {
	if s.pool == nil {
		return ShareLookup{}, errPublicStoreUnavailable
	}
	var row showcaseRow
	query := `select ` + showcaseColumns + ` from project_shares s join projects p on p.id = s.project_id join users u on u.id = p.owner_id join project_types pt on pt.id = p.project_type_id left join project_versions v on v.id = p.published_version_id where s.token = $1 and p.deleted_at is null limit 1`
	err := row.scan(s.pool.QueryRow(ctx, query, token))
	if errors.Is(err, pgx.ErrNoRows) {
		return ShareLookup{Status: ShareStatusMissing}, nil
	}
	if err != nil {
		return ShareLookup{}, err
	}
	if row.shareRevoked != nil || (row.shareExpires != nil && !row.shareExpires.After(s.now())) {
		return ShareLookup{Status: ShareStatusRevoked}, nil
	}
	if row.status != "published" || len(row.scene) == 0 || string(row.scene) == "null" || row.slug == nil || *row.slug == "" {
		return ShareLookup{Status: ShareStatusMissing}, nil
	}
	base, err := s.toPublicShowcase(ctx, &row, locale)
	if err != nil {
		return ShareLookup{}, err
	}
	filled, err := s.fillSceneMaterialTextures(ctx, base.Scene)
	if err != nil {
		return ShareLookup{}, err
	}
	base.Scene = filled
	return ShareLookup{Status: ShareStatusOK, Showcase: &PublicSharedShowcase{
		PublicShowcase:   *base,
		Mode:             "view",
		Visibility:       row.visibility,
		ShareToken:       row.shareToken,
		AllowMultiplayer: row.allowMultiplayer,
	}}, nil
}

func (s *PGStore) toPublicShowcase(ctx context.Context, row *showcaseRow, locale string) (*PublicShowcase, error) {
	gridSize, err := numericFloat(row.gridSize)
	if err != nil {
		return nil, err
	}
	project := &PublicShowcase{
		ID:           row.id,
		Name:         row.name,
		Description:  row.description,
		ThumbnailURL: row.thumbnailURL,
		Scene:        rawObject(row.scene),
		Owner: ShowcaseOwner{
			ID:          row.ownerID,
			DisplayName: row.ownerName,
			Username:    row.ownerUsername,
		},
		ProjectType: ShowcaseProjectType{
			ID:          row.typeID,
			Code:        row.typeCode,
			Unit:        normalizeUnit(row.unit),
			DisplayUnit: normalizeUnit(row.displayUnit),
			GridSize:    gridSize,
			Config:      normalizeProjectTypeConfig(row.typeConfig),
		},
		PublishedAt: isoTimePtr(row.publishedAt),
		UpdatedAt:   isoTime(row.updatedAt),
	}
	if row.slug != nil {
		project.Slug = *row.slug
	}
	ids := []string{row.typeID}
	var typeName string
	if err := s.loadCatalogTranslations(ctx, "project_type_translations", "project_type_id", ids, locale, func(_ int, text translationText) {
		typeName = text.name
	}); err != nil {
		return nil, err
	}
	project.ProjectType.Name = typeName
	return project, nil
}

func (s *PGStore) fillSceneMaterialTextures(ctx context.Context, raw json.RawMessage) (json.RawMessage, error) {
	ids := sceneMaterialSourceIDs(raw)
	if len(ids) == 0 {
		return raw, nil
	}
	uuidIDs, err := uuidArrayParams(ids)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `select id::text, params from materials where id = any($1::uuid[]) and params is not null`, uuidIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	paramsByID := make(map[string]map[string]any)
	for rows.Next() {
		var id string
		var rawParams json.RawMessage
		if err := rows.Scan(&id, &rawParams); err != nil {
			return nil, err
		}
		var params map[string]any
		if decodeJSON(rawParams, &params) == nil && params != nil {
			paramsByID[id] = params
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return fillSceneWithMaterialParams(raw, paramsByID)
}

func sceneMaterialSourceIDs(raw json.RawMessage) []string {
	var scene map[string]any
	if decodeJSON(raw, &scene) != nil || scene == nil {
		return nil
	}
	materialsMap, ok := scene["materials"].(map[string]any)
	if !ok {
		return nil
	}
	ids := make([]string, 0)
	seen := make(map[string]struct{})
	for _, value := range materialsMap {
		material, ok := value.(map[string]any)
		if !ok {
			continue
		}
		id, ok := material["sourceMaterialId"].(string)
		if !ok || id == "" {
			continue
		}
		if _, exists := seen[id]; exists {
			continue
		}
		seen[id] = struct{}{}
		ids = append(ids, id)
	}
	return ids
}

func fillSceneWithMaterialParams(raw json.RawMessage, paramsByID map[string]map[string]any) (json.RawMessage, error) {
	if len(paramsByID) == 0 {
		return raw, nil
	}
	var scene map[string]any
	if decodeJSON(raw, &scene) != nil || scene == nil {
		return raw, nil
	}
	materialsMap, ok := scene["materials"].(map[string]any)
	if !ok {
		return raw, nil
	}
	channels := []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"}
	filled := make(map[string]any, len(materialsMap))
	for id, value := range materialsMap {
		material, ok := value.(map[string]any)
		if !ok {
			filled[id] = value
			continue
		}
		sourceID, _ := material["sourceMaterialId"].(string)
		params := paramsByID[sourceID]
		if params == nil {
			filled[id] = material
			continue
		}
		copyMaterial := make(map[string]any, len(material)+len(channels))
		for key, item := range material {
			copyMaterial[key] = item
		}
		for _, channel := range channels {
			current := copyMaterial[channel]
			if current != nil {
				continue
			}
			if source := params[channel]; source != nil {
				copyMaterial[channel] = source
			} else {
				copyMaterial[channel] = nil
			}
		}
		filled[id] = copyMaterial
	}
	scene["materials"] = filled
	return json.Marshal(scene)
}

func (s *PGStore) WriteAudit(ctx context.Context, entry AuditEntry) error {
	if s.pool == nil {
		return errPublicStoreUnavailable
	}
	_, err := s.pool.Exec(ctx, `insert into audit_logs (actor_id, actor_email, action, target_type, target_id, ip, user_agent, request_id, metadata) values (null, null, $1, $2, $3, $4, $5, null, '{}'::jsonb)`, entry.Action, entry.TargetType, entry.TargetID, entry.IP, entry.UserAgent)
	if err != nil {
		return fmt.Errorf("write showcase audit: %w", err)
	}
	return nil
}
