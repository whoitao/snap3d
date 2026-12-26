package content

import (
	"context"
	"fmt"
	"strings"
	"time"
)

func entityExists(ctx context.Context, executor dbExecutor, entity, id string) (bool, error) {
	definition := TranslationEntities[entity]
	var found string
	err := executor.QueryRow(ctx, fmt.Sprintf(`select id::text from %s where id::text = $1 limit 1`, definition.Table), id).Scan(&found)
	if isNoRows(err) {
		return false, nil
	}
	return err == nil, err
}

func (s *PGStore) ListTranslations(ctx context.Context, entity, entityID string) (*TranslationMatrix, error) {
	exists, err := entityExists(ctx, s.pool, entity, entityID)
	if err != nil || !exists {
		return nil, err
	}
	if !exists {
		return nil, nil
	}
	languages, err := readLanguages(ctx, s.pool)
	if err != nil {
		return nil, err
	}
	definition := TranslationEntities[entity]
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`select locale, name, description, updated_at from %s where %s::text = $1`, definition.TranslationTable, definition.IDColumn), entityID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	type saved struct {
		name, description *string
		updatedAt         *time.Time
	}
	translations := map[string]saved{}
	for rows.Next() {
		var locale string
		var entry saved
		var updatedAt time.Time
		if err := rows.Scan(&locale, &entry.name, &entry.description, &updatedAt); err != nil {
			return nil, err
		}
		entry.updatedAt = &updatedAt
		translations[locale] = entry
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	defaultLocale := ""
	items := make([]TranslationEntry, 0)
	missing := make([]string, 0)
	for _, language := range languages {
		if language.IsDefault {
			defaultLocale = language.Code
		}
		if !language.IsEnabled && !language.IsDefault {
			continue
		}
		translation, ok := translations[language.Code]
		item := TranslationEntry{Locale: language.Code, NativeName: language.NativeName, Direction: language.Direction, IsDefault: language.IsDefault, IsEnabled: language.IsEnabled}
		if ok {
			item.Name, item.Description, item.Translated, item.UpdatedAt = translation.name, translation.description, true, isoTimePtr(translation.updatedAt)
		} else {
			missing = append(missing, language.Code)
		}
		items = append(items, item)
	}
	return &TranslationMatrix{Entity: entity, EntityID: entityID, DefaultLocale: defaultLocale, Items: items, MissingLocales: missing}, nil
}

func (s *PGStore) UpsertTranslation(ctx context.Context, entity, entityID, locale string, input TranslationInput) (string, error) {
	exists, err := entityExists(ctx, s.pool, entity, entityID)
	if err != nil || !exists {
		return "not_found", err
	}
	languages, err := readLanguages(ctx, s.pool)
	if err != nil {
		return "internal_error", err
	}
	found := false
	for _, language := range languages {
		if language.Code == locale {
			found = true
			break
		}
	}
	if !found {
		return "language_not_found", nil
	}
	if err := upsertTranslationRow(ctx, s.pool, entity, entityID, locale, input, time.Now()); err != nil {
		return "internal_error", err
	}
	return "ok", nil
}

func (s *PGStore) DeleteTranslation(ctx context.Context, entity, entityID, locale string) (string, error) {
	exists, err := entityExists(ctx, s.pool, entity, entityID)
	if err != nil || !exists {
		return "not_found", err
	}
	defaultLocale, err := readDefaultLocale(ctx, s.pool)
	if err != nil {
		return "internal_error", err
	}
	if locale == defaultLocale {
		return "default_locked", nil
	}
	languages, err := readLanguages(ctx, s.pool)
	if err != nil {
		return "internal_error", err
	}
	found := false
	for _, language := range languages {
		if language.Code == locale {
			found = true
			break
		}
	}
	if !found {
		return "language_not_found", nil
	}
	definition := TranslationEntities[entity]
	result, err := s.pool.Exec(ctx, fmt.Sprintf(`delete from %s where %s::text = $1 and locale = $2`, definition.TranslationTable, definition.IDColumn), entityID, locale)
	if err != nil {
		return "internal_error", err
	}
	if result.RowsAffected() == 0 {
		return "translation_not_found", nil
	}
	return "ok", nil
}

const thumbnailJobSelect = `select id::text, entity_type, entity_id::text, status, attempts, last_error, requested_by::text, created_at, updated_at, completed_at from thumbnail_jobs`

func scanThumbnailJob(row scanner) (*ThumbnailJobView, error) {
	var view ThumbnailJobView
	var createdAt, updatedAt time.Time
	var completedAt *time.Time
	if err := row.Scan(&view.ID, &view.EntityType, &view.EntityID, &view.Status, &view.Attempts, &view.LastError, &view.RequestedBy, &createdAt, &updatedAt, &completedAt); err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	view.CreatedAt, view.UpdatedAt, view.CompletedAt = isoTime(createdAt), isoTime(updatedAt), isoTimePtr(completedAt)
	return &view, nil
}

func (s *PGStore) ListThumbnailJobs(ctx context.Context, query ThumbnailJobQuery) ([]ThumbnailJobView, int, error) {
	conditions, args := []string{}, []any{}
	if query.Status != "" {
		args = append(args, query.Status)
		conditions = append(conditions, fmt.Sprintf("status = $%d", len(args)))
	}
	if query.EntityType != "" {
		args = append(args, query.EntityType)
		conditions = append(conditions, fmt.Sprintf("entity_type = $%d", len(args)))
	}
	where := whereSQL(conditions)
	var total int
	if err := s.pool.QueryRow(ctx, "select count(*)::int from thumbnail_jobs"+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, query.Limit, (query.Page-1)*query.Limit)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`%s%s order by created_at desc limit $%d offset $%d`, thumbnailJobSelect, where, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]ThumbnailJobView, 0)
	for rows.Next() {
		view, err := scanThumbnailJob(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, *view)
	}
	return items, total, rows.Err()
}

func (s *PGStore) EnqueueThumbnailJobs(ctx context.Context, input CreateThumbnailJobsInput, requestedBy string) ([]ThumbnailJobView, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	items := make([]ThumbnailJobView, 0, len(input.IDs))
	for _, id := range input.IDs {
		view, err := scanThumbnailJob(tx.QueryRow(ctx, `insert into thumbnail_jobs (entity_type, entity_id, requested_by) values ($1,$2::uuid,$3::uuid) on conflict do nothing returning id::text, entity_type, entity_id::text, status, attempts, last_error, requested_by::text, created_at, updated_at, completed_at`, input.EntityType, id, requestedBy))
		if err != nil {
			return nil, err
		}
		if view != nil {
			items = append(items, *view)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) UpdateThumbnailJob(ctx context.Context, id string, patch ThumbnailJobPatch) (*ThumbnailJobView, error) {
	sets, args := []string{}, []any{}
	switch patch.Status {
	case "running":
		args = append(args, patch.Status)
		sets = append(sets, fmt.Sprintf("status = $%d", len(args)), "last_error = null", "attempts = attempts + 1")
	case "done":
		args = append(args, patch.Status)
		sets = append(sets, fmt.Sprintf("status = $%d", len(args)), "last_error = null", "completed_at = now()")
	case "failed":
		message := "缩略图生成失败"
		if patch.Error != nil {
			message = *patch.Error
		}
		args = append(args, patch.Status, message)
		sets = append(sets, fmt.Sprintf("status = $%d", len(args)-1), fmt.Sprintf("last_error = $%d", len(args)))
	default:
		args = append(args, patch.Status)
		sets = append(sets, fmt.Sprintf("status = $%d", len(args)))
	}
	sets = append(sets, "updated_at = now()")
	args = append(args, id)
	query := fmt.Sprintf(`update thumbnail_jobs set %s where id::text = $%d returning id::text, entity_type, entity_id::text, status, attempts, last_error, requested_by::text, created_at, updated_at, completed_at`, strings.Join(sets, ", "), len(args))
	return scanThumbnailJob(s.pool.QueryRow(ctx, query, args...))
}

func (s *PGStore) ThumbnailCoverage(ctx context.Context) (*ThumbnailCoverage, error) {
	specs := []struct {
		entity, table string
	}{{"project_type", "project_types"}, {"asset_preset", "asset_presets"}, {"material", "materials"}, {"environment", "environments"}, {"light", "lights"}, {"scene_template", "scene_templates"}}
	items := make([]ThumbnailCoverageItem, 0, len(specs))
	for _, spec := range specs {
		var total, withThumb int
		if err := s.pool.QueryRow(ctx, fmt.Sprintf(`select count(*)::int, coalesce(count(*) filter (where thumbnail_url is not null and btrim(thumbnail_url) <> ''),0)::int from %s where is_active = true`, spec.table)).Scan(&total, &withThumb); err != nil {
			return nil, err
		}
		items = append(items, ThumbnailCoverageItem{EntityType: spec.entity, Total: total, WithThumb: withThumb, Missing: total - withThumb})
	}
	rows, err := s.pool.Query(ctx, `select entity_type, status, count(*)::int from thumbnail_jobs where status in ('queued','running','failed') group by entity_type, status`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var entityType, status string
		var count int
		if err := rows.Scan(&entityType, &status, &count); err != nil {
			return nil, err
		}
		for index := range items {
			if items[index].EntityType != entityType {
				continue
			}
			switch status {
			case "queued":
				items[index].Queued = count
			case "running":
				items[index].Running = count
			case "failed":
				items[index].Failed = count
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return &ThumbnailCoverage{Items: items}, nil
}
