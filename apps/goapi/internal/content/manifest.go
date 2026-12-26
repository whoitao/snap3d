package content

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"time"
)

var manifestLocales = []string{"zh-CN", "zh-TW", "en-US", "ja-JP", "ko-KR", "fr-FR", "de-DE", "es-ES", "pt-BR", "ru-RU", "ar-SA", "hi-IN", "id-ID", "vi-VN"}

type manifestProjectType struct {
	id     string
	config map[string]any
}

type manifestMaterial struct {
	id     string
	params json.RawMessage
	active bool
}

type preparedManifest struct {
	key           string
	projectTypeID string
	category      string
	sortOrder     int
	source        string
	materialID    string
	familyKey     *string
	variantParams json.RawMessage
	geometry      *Geometry
	name          map[string]string
	tags          map[string][]string
	bbox          json.RawMessage
	anchors       json.RawMessage
	metrics       json.RawMessage
	triangles     int
	action        string
	existingID    string
}

func manifestError(result *ManifestImportResult, index int, key string, path, message string) {
	if len(result.Results) <= index {
		result.Results = append(result.Results, ManifestItemResult{Key: key, Action: "error"})
	}
	result.Results[index].Key = key
	result.Results[index].Action = "error"
	result.Results[index].Errors = append(result.Results[index].Errors, ManifestItemError{Path: path, Message: message})
}

// ImportManifests 对齐内容包导入：全量校验、dry-run、差异更新与 14 语言翻译。
func (s *PGStore) ImportManifests(ctx context.Context, manifests []any, dryRun bool, displayLocale string) (*ManifestImportResult, error) {
	result := &ManifestImportResult{DryRun: dryRun, Applied: false, Results: make([]ManifestItemResult, len(manifests)), Summary: ManifestSummary{Total: len(manifests)}}
	rows, err := s.pool.Query(ctx, `select id::text, code, config from project_types`)
	if err != nil {
		return nil, err
	}
	projectTypes := map[string]manifestProjectType{}
	for rows.Next() {
		var id, code string
		var config []byte
		if err := rows.Scan(&id, &code, &config); err != nil {
			rows.Close()
			return nil, err
		}
		value, _ := decodeRawValue(config).(map[string]any)
		projectTypes[code] = manifestProjectType{id: id, config: value}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	materialRows, err := s.pool.Query(ctx, `select id::text, key, params, is_active from materials`)
	if err != nil {
		return nil, err
	}
	materials := map[string]manifestMaterial{}
	for materialRows.Next() {
		var id, key string
		var params []byte
		var active bool
		if err := materialRows.Scan(&id, &key, &params, &active); err != nil {
			materialRows.Close()
			return nil, err
		}
		materials[key] = manifestMaterial{id: id, params: normalizeStoredMaterialParams(params), active: active}
	}
	materialRows.Close()
	if err := materialRows.Err(); err != nil {
		return nil, err
	}
	languages, err := readLanguages(ctx, s.pool)
	if err != nil {
		return nil, err
	}
	languageSet := map[string]bool{}
	for _, language := range languages {
		languageSet[language.Code] = true
	}

	prepared := make([]preparedManifest, len(manifests))
	seenKeys := map[string]int{}
	for index, raw := range manifests {
		key := manifestRawKey(raw)
		result.Results[index] = ManifestItemResult{Key: key, Action: "error", Errors: []ManifestItemError{}}
		entry, ok := raw.(map[string]any)
		if !ok {
			manifestError(result, index, key, "", "Invalid input: expected object")
			continue
		}
		if version, exists := entry["schemaVersion"]; exists {
			number, ok := version.(json.Number)
			if !ok || number.String() != "1" {
				manifestError(result, index, key, "schemaVersion", "仅支持 schemaVersion = 1")
			}
		}
		keyValue, err := catalogKey(entry["key"], "key")
		if err != nil {
			manifestError(result, index, key, "key", err.Message)
			continue
		}
		result.Results[index].Key = keyValue
		if previous, duplicate := seenKeys[keyValue]; duplicate {
			manifestError(result, index, keyValue, "key", "manifest 内 key 重复")
			_ = previous
			continue
		}
		seenKeys[keyValue] = index
		projectCode, err := projectTypeCode(entry["projectType"], "projectType")
		if err != nil {
			manifestError(result, index, keyValue, "projectType", err.Message)
			continue
		}
		if !strings.HasPrefix(keyValue, projectCode+".") {
			manifestError(result, index, keyValue, "key", "key 必须以 projectType 为前缀")
		}
		projectType, exists := projectTypes[projectCode]
		if !exists {
			manifestError(result, index, keyValue, "projectType", "projectType 不存在")
		}
		category, err := requiredString(entry, "category", 40, "分类不能为空")
		if err != nil {
			manifestError(result, index, keyValue, "category", err.Message)
			continue
		}
		if exists && !manifestCategoryExists(projectType.config, category) {
			manifestError(result, index, keyValue, "category", "category 不在该 projectType 的 assetCategories 中")
		}
		materialKey, err := catalogKey(entry["materialKey"], "materialKey")
		if err != nil {
			manifestError(result, index, keyValue, "materialKey", err.Message)
			continue
		}
		material, exists := materials[materialKey]
		if !exists || !material.active {
			manifestError(result, index, keyValue, "materialKey", "引用的 materialKey 不存在或未启用")
			continue
		}
		names, nameErrors := manifestLocalizedStrings(entry["name"], "name", true, languageSet)
		for _, issue := range nameErrors {
			manifestError(result, index, keyValue, issue.Path, issue.Message)
		}
		tags, tagErrors := manifestLocalizedTags(entry["tags"], languageSet)
		for _, issue := range tagErrors {
			manifestError(result, index, keyValue, issue.Path, issue.Message)
		}
		if len(names) != len(manifestLocales) || len(tags) != len(manifestLocales) {
			continue
		}
		materialized, err := materializeManifestGeometry(entry["geometry"], materials)
		if err != nil {
			manifestError(result, index, keyValue, "geometry", err.Message)
			continue
		}
		geometry, bodyErr := ParseGeometry(materialized)
		if bodyErr != nil {
			manifestError(result, index, keyValue, "geometry", bodyErr.Message)
			continue
		}
		bbox, anchors, metrics := computeAssetMeta(geometry, material.params)
		var metricView struct {
			Nodes, Triangles int
		}
		_ = json.Unmarshal(metrics, &metricView)
		if exists {
			maxNodes, maxTriangles := manifestLimits(projectType.config)
			if metricView.Nodes > maxNodes {
				manifestError(result, index, keyValue, "geometry", fmt.Sprintf("节点数 %d 超过上限 %d", metricView.Nodes, maxNodes))
			}
			if metricView.Triangles > maxTriangles {
				manifestError(result, index, keyValue, "geometry", fmt.Sprintf("三角面数 %d 超过上限 %d", metricView.Triangles, maxTriangles))
			}
		}
		sortOrder, _, err := intField(entry, "sortOrder", "", 0, 9999, 0)
		if err != nil {
			manifestError(result, index, keyValue, "sortOrder", err.Message)
			continue
		}
		source := "manual"
		if value, ok := entry["source"].(string); ok && value == "system" {
			source = "system"
		}
		familyKey, _, err := nullableStringField(entry, "familyKey", "", 120)
		if err != nil {
			manifestError(result, index, keyValue, "familyKey", err.Message)
			continue
		}
		variantParams := rawJSON(map[string]any{})
		if value, ok := entry["variantParams"]; ok {
			if _, err := objectValue(value, "variantParams"); err != nil {
				manifestError(result, index, keyValue, "variantParams", err.Message)
				continue
			}
			variantParams = rawJSON(value)
		}
		prepared[index] = preparedManifest{key: keyValue, projectTypeID: projectType.id, category: category, sortOrder: sortOrder, source: source,
			materialID: material.id, familyKey: familyKey, variantParams: variantParams, geometry: geometry, name: names, tags: tags,
			bbox: bbox, anchors: anchors, metrics: metrics, triangles: metricView.Triangles, action: "create"}
	}
	if len(result.Results) > 0 {
		for index := range result.Results {
			if result.Results[index].Action == "error" && len(result.Results[index].Errors) == 0 && prepared[index].key == "" {
				result.Results[index].Errors = append(result.Results[index].Errors, ManifestItemError{Path: "", Message: "manifest 不合法"})
			}
		}
	}
	keys := make([]string, 0)
	for _, item := range prepared {
		if item.key != "" {
			keys = append(keys, item.key)
		}
	}
	existing := map[string]AssetPresetView{}
	if len(keys) > 0 {
		assetRows, err := s.pool.Query(ctx, assetSelect+` where key = any($1::text[])`, keys)
		if err != nil {
			return nil, err
		}
		for assetRows.Next() {
			view, err := scanAsset(assetRows)
			if err != nil {
				assetRows.Close()
				return nil, err
			}
			existing[view.Key] = *view
		}
		assetRows.Close()
		if err := assetRows.Err(); err != nil {
			return nil, err
		}
	}
	for index := range prepared {
		item := &prepared[index]
		if item.key == "" {
			continue
		}
		if current, ok := existing[item.key]; ok {
			item.existingID, item.action = current.ID, "update"
			if manifestUnchanged(current, *item) {
				item.action = "unchanged"
			}
		}
		result.Results[index].ID = item.existingID
		if len(result.Results[index].Errors) > 0 {
			result.Results[index].Action = "error"
			continue
		}
		result.Results[index].Action = item.action
	}
	summarizeManifest(result)
	if dryRun || result.Summary.Error > 0 {
		return result, nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for index := range prepared {
		item := &prepared[index]
		if item.action == "unchanged" || result.Results[index].Action == "error" {
			continue
		}
		id := item.existingID
		if item.action == "create" {
			if err := tx.QueryRow(ctx, `insert into asset_presets (key,project_type_id,category,kind,geometry,material_id,family_key,variant_params,tags,triangle_count,is_system,is_active,sort_order,source,review_status,bbox,anchors,metrics) values ($1,$2::uuid,$3,$4,$5::jsonb,$6::uuid,$7,$8::jsonb,'{}'::text[],$9,true,true,$10,$11,'approved',$12::jsonb,$13::jsonb,$14::jsonb) returning id::text`,
				item.key, item.projectTypeID, item.category, item.geometry.Kind, string(rawJSON(item.geometry.Raw)), item.materialID, item.familyKey, string(item.variantParams), item.triangles, item.sortOrder, item.source, string(item.bbox), string(item.anchors), string(item.metrics)).Scan(&id); err != nil {
				return nil, err
			}
		} else {
			if _, err := tx.Exec(ctx, `update asset_presets set project_type_id=$2::uuid,category=$3,kind=$4,geometry=$5::jsonb,material_id=$6::uuid,family_key=$7,variant_params=$8::jsonb,tags='{}'::text[],triangle_count=$9,sort_order=$10,source=$11,is_system=true,is_active=true,review_status='approved',bbox=$12::jsonb,anchors=$13::jsonb,metrics=$14::jsonb,updated_at=now() where id::text=$1`,
				id, item.projectTypeID, item.category, item.geometry.Kind, string(rawJSON(item.geometry.Raw)), item.materialID, item.familyKey, string(item.variantParams), item.triangles, item.sortOrder, item.source, string(item.bbox), string(item.anchors), string(item.metrics)); err != nil {
				return nil, err
			}
		}
		result.Results[index].ID = id
		for _, locale := range manifestLocales {
			description := localizedTagsDescription(item.tags[locale])
			if item.action == "create" {
				if _, err := tx.Exec(ctx, `insert into asset_preset_translations (asset_preset_id,locale,name,description,updated_at) values ($1::uuid,$2,$3,$4,now())`, id, locale, item.name[locale], description); err != nil {
					return nil, err
				}
			} else if err := upsertTranslationRow(ctx, tx, "asset_preset", id, locale, TranslationInput{Name: item.name[locale], Description: description}, time.Now()); err != nil {
				return nil, err
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	result.Applied = true
	for _, item := range result.Results {
		if item.ID == "" || item.Action == "error" {
			continue
		}
		asset, err := s.FindAssetByID(ctx, item.ID, displayLocale)
		if err != nil {
			return nil, err
		}
		if asset != nil {
			result.Assets = append(result.Assets, *asset)
		}
	}
	return result, nil
}

func manifestRawKey(raw any) string {
	object, _ := raw.(map[string]any)
	key, _ := object["key"].(string)
	return key
}

func manifestCategoryExists(config map[string]any, category string) bool {
	categories, _ := config["assetCategories"].([]any)
	for _, value := range categories {
		entry, _ := value.(map[string]any)
		if entry["key"] == category {
			return true
		}
	}
	return false
}

func manifestLocalizedStrings(raw any, field string, trim bool, languages map[string]bool) (map[string]string, []ManifestItemError) {
	result := map[string]string{}
	issues := []ManifestItemError{}
	object, ok := raw.(map[string]any)
	if !ok {
		return result, []ManifestItemError{{Path: field, Message: "Invalid input: expected record"}}
	}
	for locale, value := range object {
		if !manifestLocale(locale) {
			issues = append(issues, ManifestItemError{Path: field + "." + locale, Message: "未知语言：" + locale})
		}
		text, ok := value.(string)
		if trim {
			text = strings.TrimSpace(text)
		}
		if !ok || text == "" || len([]rune(text)) > 120 {
			issues = append(issues, ManifestItemError{Path: field + "." + locale, Message: "Invalid input: expected string"})
		} else {
			result[locale] = text
		}
	}
	for _, locale := range manifestLocales {
		if !languages[locale] {
			issues = append(issues, ManifestItemError{Path: field + "." + locale, Message: "数据库语言缺少 " + locale})
		}
		if _, ok := object[locale]; !ok {
			issues = append(issues, ManifestItemError{Path: field + "." + locale, Message: "缺少语言 " + locale})
		}
	}
	return result, issues
}

func manifestLocale(locale string) bool {
	for _, item := range manifestLocales {
		if item == locale {
			return true
		}
	}
	return false
}

func manifestLocalizedTags(raw any, languages map[string]bool) (map[string][]string, []ManifestItemError) {
	result := map[string][]string{}
	issues := []ManifestItemError{}
	object, ok := raw.(map[string]any)
	if !ok {
		return result, []ManifestItemError{{Path: "tags", Message: "Invalid input: expected record"}}
	}
	for locale, value := range object {
		if !manifestLocale(locale) {
			issues = append(issues, ManifestItemError{Path: "tags." + locale, Message: "未知语言：" + locale})
			continue
		}
		array, ok := value.([]any)
		if !ok || len(array) < 1 || len(array) > 8 {
			issues = append(issues, ManifestItemError{Path: "tags." + locale, Message: "每种语言 1–8 个标签"})
			continue
		}
		tags := make([]string, 0, len(array))
		for index, value := range array {
			text, ok := value.(string)
			text = strings.TrimSpace(text)
			if !ok || text == "" || len([]rune(text)) > 40 {
				issues = append(issues, ManifestItemError{Path: fmt.Sprintf("tags.%s.%d", locale, index), Message: "Invalid input: expected string"})
			} else {
				tags = append(tags, text)
			}
		}
		result[locale] = tags
	}
	for _, locale := range manifestLocales {
		if !languages[locale] {
			issues = append(issues, ManifestItemError{Path: "tags." + locale, Message: "数据库语言缺少 " + locale})
		}
		if _, ok := object[locale]; !ok {
			issues = append(issues, ManifestItemError{Path: "tags." + locale, Message: "缺少语言 " + locale})
		}
	}
	return result, issues
}

func materializeManifestGeometry(raw any, materials map[string]manifestMaterial) (any, *BodyError) {
	object, ok := raw.(map[string]any)
	if !ok {
		return nil, pathError("geometry", "Invalid input: expected object")
	}
	if object["kind"] != "composite" {
		return raw, nil
	}
	nodes, ok := object["nodes"].([]any)
	if !ok {
		return raw, nil
	}
	materialized := make([]any, 0, len(nodes))
	for index, value := range nodes {
		node, ok := value.(map[string]any)
		if !ok {
			return nil, pathError(fmt.Sprintf("geometry.nodes.%d", index), "Invalid input: expected object")
		}
		copyNode := map[string]any{}
		for key, item := range node {
			if key != "materialKey" {
				copyNode[key] = item
			}
		}
		if key, ok := node["materialKey"].(string); ok && key != "" {
			material, exists := materials[key]
			if !exists {
				return nil, pathError(fmt.Sprintf("geometry.nodes.%d.materialKey", index), "引用的 materialKey 不存在或未启用")
			}
			params := decodeRawValue(material.params)
			paramsObject, _ := params.(map[string]any)
			paramsObject["name"] = key
			copyNode["material"] = paramsObject
		}
		materialized = append(materialized, copyNode)
	}
	copyObject := map[string]any{"kind": "composite", "nodes": materialized}
	return copyObject, nil
}

func manifestLimits(config map[string]any) (int, int) {
	maxNodes, maxTriangles := 200, 20000
	limits, _ := config["sceneLimits"].(map[string]any)
	if value, ok := limits["maxNodes"].(json.Number); ok {
		if parsed, err := value.Int64(); err == nil && int(parsed) < maxNodes {
			maxNodes = int(parsed)
		}
	}
	if value, ok := limits["maxTriangles"].(json.Number); ok {
		if parsed, err := value.Int64(); err == nil && int(parsed) < maxTriangles {
			maxTriangles = int(parsed)
		}
	}
	return maxNodes, maxTriangles
}

func localizedTagsDescription(tags []string) *string {
	if len(tags) == 0 {
		return nil
	}
	text := strings.Join(tags, " · ")
	return &text
}

func manifestUnchanged(current AssetPresetView, next preparedManifest) bool {
	if current.ProjectTypeID == nil || *current.ProjectTypeID != next.projectTypeID || current.Category != next.category || current.Kind != next.geometry.Kind || current.MaterialID == nil || *current.MaterialID != next.materialID || current.SortOrder != next.sortOrder || current.Source != next.source || !current.IsSystem || !current.IsActive || current.ReviewStatus != "approved" || current.TriangleCount == nil || *current.TriangleCount != next.triangles {
		return false
	}
	if (current.FamilyKey == nil) != (next.familyKey == nil) || (current.FamilyKey != nil && *current.FamilyKey != *next.familyKey) {
		return false
	}
	return reflect.DeepEqual(normalizeForCompare(current.Geometry), normalizeForCompare(rawJSON(next.geometry.Raw))) && reflect.DeepEqual(normalizeForCompare(current.VariantParams), normalizeForCompare(next.variantParams))
}

func normalizeForCompare(raw json.RawMessage) any {
	var value any
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil
	}
	return value
}

func summarizeManifest(result *ManifestImportResult) {
	result.Summary = ManifestSummary{Total: len(result.Results)}
	for _, item := range result.Results {
		switch item.Action {
		case "create":
			result.Summary.Create++
		case "update":
			result.Summary.Update++
		case "unchanged":
			result.Summary.Unchanged++
		case "error":
			result.Summary.Error++
		}
	}
}
