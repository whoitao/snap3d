package projects

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	domain "github.com/whoitao/snap3d/apps/goapi/internal/scene"
)

type PGStore struct{ pool *pgxpool.Pool }

func NewPGStore(pool *pgxpool.Pool) *PGStore { return &PGStore{pool: pool} }

const projectTypeNameSQL = `coalesce((select pt.name from project_type_translations pt where pt.project_type_id = project_types.id and pt.locale = (select code from languages where is_default = true limit 1)), project_types.code)`

const projectSummaryColumns = `p.id::text, p.name, p.description, p.project_type_id::text, project_types.code, ` + projectTypeNameSQL + `, p.status, p.visibility, p.thumbnail_url, p.revision, p.last_saved_at, p.created_at, p.updated_at`

const projectSummarySelect = `select ` + projectSummaryColumns + ` from projects p join project_types on project_types.id = p.project_type_id`

const projectMetaSelect = `select ` + projectSummaryColumns + `, p.owner_id::text, p.schema_version from projects p join project_types on project_types.id = p.project_type_id`

const projectSelect = `select ` + projectSummaryColumns + `, p.owner_id::text, p.schema_version, p.scene from projects p join project_types on project_types.id = p.project_type_id`

type projectScanner interface{ Scan(dest ...any) error }

func iso(value time.Time) string { return value.UTC().Format(time.RFC3339Nano) }

func isoPointer(value *time.Time) *string {
	if value == nil {
		return nil
	}
	text := iso(*value)
	return &text
}

func cacheBust(path *string, version int) *string {
	if path == nil || *path == "" {
		return nil
	}
	separator := "?"
	if strings.Contains(*path, "?") {
		separator = "&"
	}
	value := fmt.Sprintf("%s%s%d", *path, separator+"v=", version)
	return &value
}

func scanProjectSummary(row projectScanner) (*ProjectSummary, error) {
	var summary ProjectSummary
	var lastSaved *time.Time
	var createdAt, updatedAt time.Time
	err := row.Scan(&summary.ID, &summary.Name, &summary.Description, &summary.ProjectTypeID, &summary.ProjectTypeCode, &summary.ProjectTypeName, &summary.Status, &summary.Visibility, &summary.ThumbnailURL, &summary.Revision, &lastSaved, &createdAt, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	summary.LastSavedAt = isoPointer(lastSaved)
	summary.CreatedAt, summary.UpdatedAt = iso(createdAt), iso(updatedAt)
	summary.ThumbnailURL = cacheBust(summary.ThumbnailURL, summary.Revision)
	return &summary, nil
}

func scanProjectMeta(row projectScanner) (*ProjectMeta, error) {
	var meta ProjectMeta
	var lastSaved *time.Time
	var createdAt, updatedAt time.Time
	err := row.Scan(&meta.ID, &meta.Name, &meta.Description, &meta.ProjectTypeID, &meta.ProjectTypeCode, &meta.ProjectTypeName, &meta.Status, &meta.Visibility, &meta.ThumbnailURL, &meta.Revision, &lastSaved, &createdAt, &updatedAt, &meta.OwnerID, &meta.SchemaVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	meta.LastSavedAt = isoPointer(lastSaved)
	meta.CreatedAt, meta.UpdatedAt = iso(createdAt), iso(updatedAt)
	meta.ThumbnailURL = cacheBust(meta.ThumbnailURL, meta.Revision)
	return &meta, nil
}

func scanProject(row projectScanner) (*Project, error) {
	var project Project
	var lastSaved *time.Time
	var createdAt, updatedAt time.Time
	var scene json.RawMessage
	err := row.Scan(&project.ID, &project.Name, &project.Description, &project.ProjectTypeID, &project.ProjectTypeCode, &project.ProjectTypeName, &project.Status, &project.Visibility, &project.ThumbnailURL, &project.Revision, &lastSaved, &createdAt, &updatedAt, &project.OwnerID, &project.SchemaVersion, &scene)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	project.LastSavedAt = isoPointer(lastSaved)
	project.CreatedAt, project.UpdatedAt = iso(createdAt), iso(updatedAt)
	project.ThumbnailURL = cacheBust(project.ThumbnailURL, project.Revision)
	if len(scene) == 0 || string(scene) == "null" {
		scene = json.RawMessage(`{}`)
	}
	project.Scene = scene
	return &project, nil
}

func schemaVersion(raw json.RawMessage) int {
	var value struct {
		SchemaVersion int `json:"schemaVersion"`
	}
	if json.Unmarshal(raw, &value) != nil || value.SchemaVersion == 0 {
		return 1
	}
	return value.SchemaVersion
}

func nodeCount(raw json.RawMessage) int {
	var value struct {
		Nodes []json.RawMessage `json:"nodes"`
	}
	if json.Unmarshal(raw, &value) != nil {
		return 0
	}
	return len(value.Nodes)
}

func sceneMetrics(raw json.RawMessage) (nodes, triangles int, bytes int64) {
	budget := domain.ComputeBudget(raw, domain.BudgetLimits{})
	bytes = int64(len(raw))
	if budget.Totals.Bytes != nil {
		bytes = int64(*budget.Totals.Bytes)
	}
	return budget.Totals.Nodes, budget.Totals.Triangles, bytes
}

func (s *PGStore) fillMaterialTextures(ctx context.Context, project *Project) error {
	if project == nil {
		return nil
	}
	var scene map[string]any
	decoder := json.NewDecoder(strings.NewReader(string(project.Scene)))
	decoder.UseNumber()
	if decoder.Decode(&scene) != nil {
		return nil
	}
	materials, ok := scene["materials"].(map[string]any)
	if !ok {
		return nil
	}
	ids := make([]string, 0)
	seen := map[string]bool{}
	for _, value := range materials {
		material, _ := value.(map[string]any)
		id, _ := material["sourceMaterialId"].(string)
		if id != "" && !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := s.pool.Query(ctx, `select id::text, params from materials where id::text = any($1::text[]) and params is not null`, ids)
	if err != nil {
		return err
	}
	params := map[string]map[string]any{}
	for rows.Next() {
		var id string
		var raw json.RawMessage
		if rows.Scan(&id, &raw) == nil {
			var value map[string]any
			if json.Unmarshal(raw, &value) == nil {
				params[id] = value
			}
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	channels := []string{"map", "normalMap", "roughnessMap", "aoMap", "metalnessMap", "emissiveMap", "alphaMap"}
	for _, value := range materials {
		material, _ := value.(map[string]any)
		id, _ := material["sourceMaterialId"].(string)
		source := params[id]
		for _, channel := range channels {
			if current, exists := material[channel]; !exists || current == nil {
				material[channel] = source[channel]
			}
		}
	}
	encoded, err := json.Marshal(scene)
	if err == nil {
		project.Scene = encoded
	}
	return err
}

func (s *PGStore) Find(ctx context.Context, id, ownerID string) (*Project, error) {
	project, err := scanProject(s.pool.QueryRow(ctx, projectSelect+` where p.id::text = $1 and p.owner_id::text = $2 and p.deleted_at is null limit 1`, id, ownerID))
	if err != nil || project == nil {
		return nil, err
	}
	if err := s.fillMaterialTextures(ctx, project); err != nil {
		return nil, err
	}
	return project, nil
}

func (s *PGStore) FindMeta(ctx context.Context, id, ownerID string) (*ProjectMeta, error) {
	return scanProjectMeta(s.pool.QueryRow(ctx, projectMetaSelect+` where p.id::text = $1 and p.owner_id::text = $2 and p.deleted_at is null limit 1`, id, ownerID))
}

func (s *PGStore) List(ctx context.Context, ownerID string, query ListQuery) ([]ProjectSummary, int, error) {
	conditions := []string{`p.owner_id::text = $1`, `p.deleted_at is null`}
	args := []any{ownerID}
	add := func(condition string, value any) {
		args = append(args, value)
		conditions = append(conditions, fmt.Sprintf(condition, len(args)))
	}
	if query.Q != "" {
		add(`p.name ilike $%d`, "%"+query.Q+"%")
	}
	if query.ProjectTypeID != "" {
		add(`p.project_type_id::text = $%d`, query.ProjectTypeID)
	}
	if query.Status != "" && query.Status != "all" {
		add(`p.status = $%d`, query.Status)
	}
	where := ` where ` + strings.Join(conditions, ` and `)
	var total int
	if err := s.pool.QueryRow(ctx, `select count(*)::int from projects p`+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by p.updated_at desc limit $%d offset $%d`, projectSummarySelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]ProjectSummary, 0)
	published := make([]string, 0)
	indices := map[string]int{}
	for rows.Next() {
		summary, err := scanProjectSummary(rows)
		if err != nil {
			return nil, 0, err
		}
		indices[summary.ID] = len(items)
		if summary.Status == "published" {
			published = append(published, summary.ID)
		}
		items = append(items, *summary)
	}
	if err := rows.Err(); err != nil || len(published) == 0 {
		return items, total, err
	}
	shareRows, err := s.pool.Query(ctx, `select project_id::text, token from project_shares where project_id::text = any($1::text[]) and revoked_at is null and (expires_at is null or expires_at > now()) order by created_at desc`, published)
	if err != nil {
		return nil, 0, err
	}
	defer shareRows.Close()
	for shareRows.Next() {
		var id, token string
		if err := shareRows.Scan(&id, &token); err != nil {
			return nil, 0, err
		}
		if index, ok := indices[id]; ok && items[index].ShareURL == nil {
			items[index].ShareURL = "/share/" + token
		}
	}
	for _, id := range published {
		if index := indices[id]; items[index].ShareURL == nil {
			items[index].ShareURL = (*string)(nil)
		}
	}
	return items, total, shareRows.Err()
}

func (s *PGStore) Count(ctx context.Context, ownerID string) (int, error) {
	var count int
	err := s.pool.QueryRow(ctx, `select count(*)::int from projects where owner_id::text = $1 and deleted_at is null`, ownerID).Scan(&count)
	return count, err
}

func (s *PGStore) Create(ctx context.Context, ownerID string, input CreateInput) (*ProjectSummary, error) {
	scene := input.Scene
	lastSaved := false
	if len(scene) > 0 {
		lastSaved = true
	} else {
		scene = json.RawMessage(`{"schemaVersion":2,"nodes":[]}`)
	}
	var id string
	err := s.pool.QueryRow(ctx, `insert into projects (owner_id, project_type_id, name, description, scene, schema_version, revision, status, visibility, last_saved_at) values ($1::uuid,$2::uuid,$3,$4,$5::jsonb,$6,1,'draft','private',case when $7 then now() else null end) returning id::text`, ownerID, input.ProjectTypeID, input.Name, input.Description, string(scene), schemaVersion(scene), lastSaved).Scan(&id)
	if err != nil {
		return nil, err
	}
	meta, err := s.FindMeta(ctx, id, ownerID)
	if err != nil || meta == nil {
		return nil, err
	}
	return &meta.ProjectSummary, nil
}

func (s *PGStore) Copy(ctx context.Context, id, ownerID, name string) (*ProjectSummary, error) {
	var copyID string
	err := s.pool.QueryRow(ctx, `insert into projects (owner_id, project_type_id, name, description, scene, schema_version, revision, status, visibility, last_saved_at) select $1::uuid, p.project_type_id, $3, p.description, p.scene, p.schema_version, 1, 'draft', 'private', now() from projects p where p.id::text = $2 and p.owner_id::text = $1 and p.deleted_at is null returning id::text`, ownerID, id, name).Scan(&copyID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	meta, err := s.FindMeta(ctx, copyID, ownerID)
	if err != nil || meta == nil {
		return nil, err
	}
	return &meta.ProjectSummary, nil
}

func (s *PGStore) Update(ctx context.Context, id, ownerID string, input UpdateInput) (*ProjectSummary, error) {
	sets := []string{`updated_at = now()`, `revision = revision + 1`}
	args := make([]any, 0)
	if input.Name != nil {
		args = append(args, *input.Name)
		sets = append(sets, fmt.Sprintf(`name = $%d`, len(args)))
	}
	if input.DescriptionSet {
		args = append(args, input.Description)
		sets = append(sets, fmt.Sprintf(`description = $%d`, len(args)))
	}
	if len(input.Scene) > 0 {
		args = append(args, string(input.Scene), schemaVersion(input.Scene))
		sets = append(sets, fmt.Sprintf(`scene = $%d::jsonb, schema_version = $%d, last_saved_at = now()`, len(args)-1, len(args)))
	}
	args = append(args, id, ownerID)
	result, err := s.pool.Exec(ctx, fmt.Sprintf(`update projects set %s where id::text = $%d and owner_id::text = $%d and deleted_at is null`, strings.Join(sets, `, `), len(args)-1, len(args)), args...)
	if err != nil || result.RowsAffected() == 0 {
		return nil, err
	}
	meta, err := s.FindMeta(ctx, id, ownerID)
	if err != nil || meta == nil {
		return nil, err
	}
	return &meta.ProjectSummary, nil
}

func catastrophicShrink(existing, incoming int) bool {
	if existing < 50 {
		return false
	}
	threshold := existing / 10
	if threshold < 20 {
		threshold = 20
	}
	return incoming < threshold
}

func (s *PGStore) SaveScene(ctx context.Context, id, ownerID string, input UpdateInput, expectedRevision int) (SaveResult, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return SaveResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var lockedOwner string
	var revision, existingNodes int
	var thumbnail *string
	var deletedAt *time.Time
	err = tx.QueryRow(ctx, `select owner_id::text, revision, case when jsonb_typeof(scene->'nodes') = 'array' then jsonb_array_length(scene->'nodes') else 0 end, thumbnail_url, deleted_at from projects where id::text = $1 for update`, id).Scan(&lockedOwner, &revision, &existingNodes, &thumbnail, &deletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return SaveResult{Reason: "not_found"}, nil
	}
	if err != nil {
		return SaveResult{}, err
	}
	if lockedOwner != ownerID || deletedAt != nil {
		return SaveResult{Reason: "not_found"}, nil
	}
	if revision != expectedRevision {
		return SaveResult{Reason: "revision_mismatch"}, nil
	}
	incomingNodes := nodeCount(input.Scene)
	shrink := catastrophicShrink(existingNodes, incomingNodes)
	if shrink && !input.AllowSceneShrink {
		return SaveResult{Reason: "scene_shrink", ExistingNodes: existingNodes, IncomingNodes: incomingNodes}, nil
	}
	var oldScene json.RawMessage
	if shrink {
		if err := tx.QueryRow(ctx, `select scene from projects where id::text = $1`, id).Scan(&oldScene); err != nil {
			return SaveResult{}, err
		}
	}
	sets := []string{`scene = $1::jsonb`, `schema_version = $2`, `last_saved_at = now()`, `updated_at = now()`, `revision = revision + 1`}
	args := []any{string(input.Scene), schemaVersion(input.Scene)}
	if input.Name != nil {
		args = append(args, *input.Name)
		sets = append(sets, fmt.Sprintf(`name = $%d`, len(args)))
	}
	if input.DescriptionSet {
		args = append(args, input.Description)
		sets = append(sets, fmt.Sprintf(`description = $%d`, len(args)))
	}
	args = append(args, id, ownerID, expectedRevision)
	updateSQL := fmt.Sprintf(`update projects set %s where id::text = $%d and owner_id::text = $%d and revision = $%d and deleted_at is null returning id::text, name, revision, last_saved_at, updated_at`, strings.Join(sets, `, `), len(args)-2, len(args)-1, len(args))
	var saved ProjectSaveResult
	var lastSaved *time.Time
	var updatedAt time.Time
	err = tx.QueryRow(ctx, updateSQL, args...).Scan(&saved.ID, &saved.Name, &saved.Revision, &lastSaved, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return SaveResult{Reason: "revision_mismatch"}, nil
	}
	if err != nil {
		return SaveResult{}, err
	}
	saved.LastSavedAt = isoPointer(lastSaved)
	saved.UpdatedAt = iso(updatedAt)
	var backup *int
	if shrink {
		var version int
		if err := tx.QueryRow(ctx, `select coalesce(max(version),0)::int + 1 from project_versions where project_id::text = $1`, id).Scan(&version); err != nil {
			return SaveResult{}, err
		}
		nodes, triangles, bytes := sceneMetrics(oldScene)
		if _, err := tx.Exec(ctx, `insert into project_versions (project_id, version, scene, label, thumbnail_url, created_by, node_count, triangle_count, byte_size) values ($1::uuid,$2,$3::jsonb,$4,$5,$6::uuid,$7,$8,$9)`, id, version, string(oldScene), fmt.Sprintf("覆盖前备份 rev %d", revision), thumbnail, ownerID, nodes, triangles, bytes); err != nil {
			return SaveResult{}, err
		}
		backup = &version
	}
	if err := tx.Commit(ctx); err != nil {
		return SaveResult{}, err
	}
	return SaveResult{Project: &saved, BackupVersion: backup, ExistingNodes: existingNodes, IncomingNodes: incomingNodes}, nil
}

func (s *PGStore) SoftDelete(ctx context.Context, id, ownerID string) (bool, error) {
	result, err := s.pool.Exec(ctx, `update projects set deleted_at = now(), updated_at = now() where id::text = $1 and owner_id::text = $2 and deleted_at is null`, id, ownerID)
	return result.RowsAffected() > 0, err
}

func (s *PGStore) Exists(ctx context.Context, id string) (bool, error) {
	var found string
	err := s.pool.QueryRow(ctx, `select id::text from projects where id::text = $1 and deleted_at is null limit 1`, id).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

func (s *PGStore) TextureUsage(ctx context.Context, projectID string) (Usage, error) {
	usage := Usage{MaxFiles: 50, MaxBytes: 20 * 1024 * 1024}
	err := s.pool.QueryRow(ctx, `select count(*)::int, coalesce(sum(bytes),0)::bigint from project_textures where project_id::text = $1`, projectID).Scan(&usage.Count, &usage.Bytes)
	return usage, err
}

func (s *PGStore) RecordTexture(ctx context.Context, projectID, ownerID, path string, bytes int64, mimeType string) error {
	_, err := s.pool.Exec(ctx, `insert into project_textures (project_id, owner_id, url, bytes, mime_type) values ($1::uuid,$2::uuid,$3,$4,$5)`, projectID, ownerID, path, bytes, mimeType)
	return err
}
