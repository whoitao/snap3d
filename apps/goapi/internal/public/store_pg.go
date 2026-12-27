package public

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/text/unicode/norm"
)

var errPublicStoreUnavailable = errors.New("public database store is not configured")

type PGStore struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

func NewPGStore(pool *pgxpool.Pool, now func() time.Time) *PGStore {
	if now == nil {
		now = time.Now
	}
	return &PGStore{pool: pool, now: now}
}

type requestCacheKey struct{}

type requestMeta struct {
	languages       []Language
	languagesLoaded bool
	defaultLocale   *string
	configs         map[string]json.RawMessage
	configLoaded    map[string]bool
}

func requestMetaCache() gin.HandlerFunc {
	return func(c *gin.Context) {
		meta := &requestMeta{configs: map[string]json.RawMessage{}, configLoaded: map[string]bool{}}
		c.Request = c.Request.WithContext(context.WithValue(c.Request.Context(), requestCacheKey{}, meta))
		c.Next()
	}
}

func metaFromContext(ctx context.Context) *requestMeta {
	meta, _ := ctx.Value(requestCacheKey{}).(*requestMeta)
	return meta
}

func (s *PGStore) ListLanguages(ctx context.Context) ([]Language, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	meta := metaFromContext(ctx)
	if meta != nil && meta.languagesLoaded {
		return meta.languages, nil
	}
	rows, err := s.pool.Query(ctx, `select code, native_name, direction, is_enabled, is_default, sort_order, created_at, updated_at from languages order by sort_order, code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]Language, 0)
	for rows.Next() {
		var item Language
		var direction string
		var createdAt, updatedAt time.Time
		if err := rows.Scan(&item.Code, &item.NativeName, &direction, &item.IsEnabled, &item.IsDefault, &item.SortOrder, &createdAt, &updatedAt); err != nil {
			return nil, err
		}
		if direction == "rtl" {
			item.Direction = "rtl"
		} else {
			item.Direction = "ltr"
		}
		item.CreatedAt = isoTime(createdAt)
		item.UpdatedAt = isoTime(updatedAt)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if meta != nil {
		meta.languages = items
		meta.languagesLoaded = true
	}
	return items, nil
}

func (s *PGStore) ListPublicProjectTypes(ctx context.Context, locale string) ([]PublicProjectType, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	rows, err := s.pool.Query(ctx, `select id::text, code, unit, display_unit, grid_size, config, default_scene, cover_url, sort_order from project_types where is_active = true order by sort_order, code`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicProjectType, 0)
	ids := make([]string, 0)
	for rows.Next() {
		var item PublicProjectType
		var unit, displayUnit string
		var gridSize pgtype.Numeric
		var config, defaultScene json.RawMessage
		if err := rows.Scan(&item.ID, &item.Code, &unit, &displayUnit, &gridSize, &config, &defaultScene, &item.CoverURL, &item.SortOrder); err != nil {
			return nil, err
		}
		item.Unit = normalizeUnit(unit)
		item.DisplayUnit = normalizeUnit(displayUnit)
		item.GridSize, err = numericFloat(gridSize)
		if err != nil {
			return nil, err
		}
		item.Config = normalizeProjectTypeConfig(config)
		item.DefaultScene = normalizeDefaultScene(defaultScene)
		items = append(items, item)
		ids = append(ids, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := s.loadCatalogTranslations(ctx, "project_type_translations", "project_type_id", ids, locale, func(index int, text translationText) {
		items[index].Name = text.name
		items[index].Description = text.description
		items[index].Locale = text.locale
		items[index].Translated = text.translated
	}); err != nil {
		return nil, err
	}
	return items, nil
}

func (s *PGStore) ListFeaturedPublicProjects(ctx context.Context) ([]PublicFeaturedProject, error) {
	if s.pool == nil {
		return nil, errPublicStoreUnavailable
	}
	rows, err := s.pool.Query(ctx, `select id::text, name, slug, featured_sort, featured, thumbnail_url from projects where status = 'published' and deleted_at is null and featured = true order by featured_sort, published_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]PublicFeaturedProject, 0)
	for rows.Next() {
		var item PublicFeaturedProject
		var slug *string
		if err := rows.Scan(&item.ID, &item.Name, &slug, &item.FeaturedSort, &item.Featured, &item.ThumbnailURL); err != nil {
			return nil, err
		}
		if slug != nil {
			item.Slug = *slug
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *PGStore) readDefaultLocale(ctx context.Context) (string, error) {
	if meta := metaFromContext(ctx); meta != nil && meta.defaultLocale != nil {
		return *meta.defaultLocale, nil
	}
	var locale string
	err := s.pool.QueryRow(ctx, `select code from languages where is_default = true limit 1`).Scan(&locale)
	if errors.Is(err, pgx.ErrNoRows) {
		locale = ""
		err = nil
	}
	if err == nil {
		if meta := metaFromContext(ctx); meta != nil {
			value := locale
			meta.defaultLocale = &value
		}
	}
	return locale, err
}

func (s *PGStore) readProjectTypeConfig(ctx context.Context, id string) (json.RawMessage, error) {
	meta := metaFromContext(ctx)
	if meta != nil && meta.configLoaded[id] {
		return meta.configs[id], nil
	}
	uuid, err := uuidParam(id)
	if err != nil {
		return nil, err
	}
	var config json.RawMessage
	err = s.pool.QueryRow(ctx, `select config from project_types where id = $1 limit 1`, uuid).Scan(&config)
	if errors.Is(err, pgx.ErrNoRows) {
		config = nil
		err = nil
	}
	if err == nil && meta != nil {
		meta.configs[id] = config
		meta.configLoaded[id] = true
	}
	return config, err
}

type translationRecord struct {
	name        string
	description *string
}

type translationText struct {
	name        string
	description *string
	locale      string
	translated  bool
}

func (s *PGStore) loadCatalogTranslations(ctx context.Context, table, idColumn string, ids []string, locale string, apply func(int, translationText)) error {
	defaultLocale, err := s.readDefaultLocale(ctx)
	if err != nil {
		return err
	}
	if defaultLocale == "" {
		defaultLocale = locale
	}
	texts, err := s.loadTranslationTexts(ctx, table, idColumn, ids, []string{locale, defaultLocale})
	if err != nil {
		return err
	}
	for i, id := range ids {
		direct, hasDirect := texts[id+":"+locale]
		fallback := texts[id+":"+defaultLocale]
		hit := fallback
		if hasDirect {
			hit = direct
		}
		resolved := translationText{
			name:       hit.name,
			locale:     defaultLocale,
			translated: hasDirect,
		}
		if hasDirect {
			resolved.locale = locale
		}
		resolved.description = hit.description
		apply(i, resolved)
	}
	return nil
}

func (s *PGStore) loadTranslationTexts(ctx context.Context, table, idColumn string, ids, locales []string) (map[string]translationRecord, error) {
	result := make(map[string]translationRecord)
	if len(ids) == 0 {
		return result, nil
	}
	uuidIDs, err := uuidArrayParams(ids)
	if err != nil {
		return nil, err
	}
	uniqueLocales := uniqueStrings(locales)
	query := fmt.Sprintf(`select %s::text, locale, name, description from %s where %s = any($1::uuid[]) and locale = any($2::text[])`, idColumn, table, idColumn)
	rows, err := s.pool.Query(ctx, query, uuidIDs, uniqueLocales)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, locale string
		var record translationRecord
		if err := rows.Scan(&id, &locale, &record.name, &record.description); err != nil {
			return nil, err
		}
		result[id+":"+locale] = record
	}
	return result, rows.Err()
}

func readCatalogWhitelist(raw json.RawMessage, key string) []string {
	var config map[string]any
	if decodeJSON(raw, &config) != nil || config == nil {
		return nil
	}
	value, exists := config[key]
	if !exists || value == nil {
		return nil
	}
	array, ok := value.([]any)
	if !ok {
		return nil
	}
	values := make([]string, 0, len(array))
	seen := make(map[string]struct{})
	for _, item := range array {
		var text string
		switch key {
		case "assetCategories":
			switch entry := item.(type) {
			case string:
				text = strings.TrimSpace(entry)
			case map[string]any:
				if entryKey, ok := entry["key"].(string); ok {
					text = strings.TrimSpace(entryKey)
				}
			}
		default:
			if entry, ok := item.(string); ok {
				text = strings.TrimSpace(entry)
			}
		}
		if text == "" {
			continue
		}
		if _, ok := seen[text]; ok {
			continue
		}
		seen[text] = struct{}{}
		values = append(values, text)
	}
	if len(array) > 0 && len(values) == 0 {
		return nil
	}
	return values
}

func normalizeCatalogSearch(value string) string {
	return strings.ToLower(strings.TrimSpace(norm.NFKC.String(value)))
}

const (
	fullWidthASCII = "０１２３４５６７８９ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ"
	halfWidthASCII = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
)

func catalogSearchCondition(args *[]any, patternValue, alias, translationTable, translationIDColumn string, columns []string, includeTags bool) string {
	full := bindArgument(args, fullWidthASCII)
	half := bindArgument(args, halfWidthASCII)
	pattern := bindArgument(args, patternValue)
	normalized := func(column string) string {
		return fmt.Sprintf("lower(translate(%s, %s, %s)) like %s", column, full, half, pattern)
	}
	parts := make([]string, 0, len(columns)+2)
	for _, column := range columns {
		parts = append(parts, normalized(column))
	}
	if includeTags {
		parts = append(parts, fmt.Sprintf("exists (select 1 from unnest(%s.tags) as tag where lower(translate(tag, %s, %s)) like %s)", alias, full, half, pattern))
	}
	if translationTable != "" {
		parts = append(parts, fmt.Sprintf("exists (select 1 from %s t where t.%s = %s.id and lower(translate(t.name, %s, %s)) like %s)", translationTable, translationIDColumn, alias, full, half, pattern))
	}
	return "(" + strings.Join(parts, " or ") + ")"
}

func bindArgument(args *[]any, value any) string {
	*args = append(*args, value)
	return fmt.Sprintf("$%d", len(*args))
}

func uuidParam(value string) (pgtype.UUID, error) {
	var uuid pgtype.UUID
	if err := uuid.Scan(value); err != nil {
		return pgtype.UUID{}, fmt.Errorf("invalid UUID %q: %w", value, err)
	}
	return uuid, nil
}

func uuidArrayParams(values []string) ([]pgtype.UUID, error) {
	result := make([]pgtype.UUID, 0, len(values))
	for _, value := range values {
		uuid, err := uuidParam(value)
		if err != nil {
			return nil, err
		}
		result = append(result, uuid)
	}
	return result, nil
}

func uniqueStrings(values []string) []string {
	result := make([]string, 0, len(values))
	seen := make(map[string]struct{}, len(values))
	for _, value := range values {
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		result = append(result, value)
	}
	return result
}

func normalizeUnit(value string) string {
	if value == "cm" || value == "mm" {
		return value
	}
	return "m"
}

func numericFloat(value pgtype.Numeric) (float64, error) {
	converted, err := value.Float64Value()
	if err != nil {
		return 0, err
	}
	if !converted.Valid {
		return 0, errors.New("numeric value is null")
	}
	return converted.Float64, nil
}
