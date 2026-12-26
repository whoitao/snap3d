package content

import (
	"encoding/json"
	"io"
	"net/url"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

func readJSONObject(c *gin.Context) (map[string]any, *BodyError) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil || len(strings.TrimSpace(string(body))) == 0 {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	object, ok := value.(map[string]any)
	if !ok {
		return nil, newBodyError("请求体必须是合法 JSON", nil)
	}
	return object, nil
}

func rejectUnknown(object map[string]any, allowed ...string) *BodyError {
	set := make(map[string]bool, len(allowed))
	for _, key := range allowed {
		set[key] = true
	}
	if unknown := unknownKeys(object, set); len(unknown) > 0 {
		return newBodyError(unrecognizedMessage(unknown), nil)
	}
	return nil
}

func rawJSON(value any) json.RawMessage {
	encoded, _ := json.Marshal(value)
	return encoded
}

func requiredString(object map[string]any, key string, max int, emptyMessage string) (string, *BodyError) {
	value, exists, err := stringField(object, key, "", true, 1, max, emptyMessage, "")
	if err != nil {
		return "", err
	}
	if !exists {
		return "", fieldError(key, "Invalid input: expected string, received undefined")
	}
	return value, nil
}

func parseListStatus(values url.Values) (string, *BodyError) {
	status := strings.TrimSpace(values.Get("status"))
	if status == "" {
		return "all", nil
	}
	if status != "all" && status != "active" && status != "inactive" {
		return "", fieldError("status", `Invalid option: expected one of "all"|"active"|"inactive"`)
	}
	return status, nil
}

func parsePagination(values url.Values) PaginationQuery {
	page, err := strconv.Atoi(values.Get("page"))
	if err != nil || page < 1 {
		page = 1
	}
	limit, err := strconv.Atoi(values.Get("limit"))
	if err != nil || limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	return PaginationQuery{Page: page, Limit: limit}
}

func parseQueryText(values url.Values, key string, max int) (string, *BodyError) {
	value := strings.TrimSpace(values.Get(key))
	if utf8.RuneCountInString(value) > max {
		return "", fieldError(key, "Too big: expected string to have <="+strconv.Itoa(max)+" characters")
	}
	return value, nil
}

func ParseProjectTypeQuery(values url.Values) (ProjectTypeQuery, *BodyError) {
	status, err := parseListStatus(values)
	if err != nil {
		return ProjectTypeQuery{}, err
	}
	q, err := parseQueryText(values, "q", 120)
	if err != nil {
		return ProjectTypeQuery{}, err
	}
	locale, err := parseQueryText(values, "locale", 15)
	if err != nil {
		return ProjectTypeQuery{}, err
	}
	return ProjectTypeQuery{PaginationQuery: parsePagination(values), Q: q, Status: status, Locale: locale}, nil
}

func ParseAssetQuery(values url.Values) (AssetQuery, *BodyError) {
	status, err := parseListStatus(values)
	if err != nil {
		return AssetQuery{}, err
	}
	q, err := parseQueryText(values, "q", 120)
	if err != nil {
		return AssetQuery{}, err
	}
	locale, err := parseQueryText(values, "locale", 15)
	if err != nil {
		return AssetQuery{}, err
	}
	query := AssetQuery{PaginationQuery: parsePagination(values), Q: q, Status: status, Locale: locale,
		ProjectTypeID: strings.TrimSpace(values.Get("projectTypeId")), Category: strings.TrimSpace(values.Get("category")),
		Kind: strings.TrimSpace(values.Get("kind")), FamilyKey: strings.TrimSpace(values.Get("familyKey")),
		ReviewStatus: strings.TrimSpace(values.Get("reviewStatus")), Supports: values.Get("supports")}
	if query.ProjectTypeID != "" && !uuidPattern.MatchString(query.ProjectTypeID) {
		return AssetQuery{}, fieldError("projectTypeId", "Invalid UUID")
	}
	if utf8.RuneCountInString(query.Category) > 40 {
		return AssetQuery{}, fieldError("category", "Too big: expected string to have <=40 characters")
	}
	if utf8.RuneCountInString(query.FamilyKey) > 120 {
		return AssetQuery{}, fieldError("familyKey", "Too big: expected string to have <=120 characters")
	}
	if query.Kind != "" && query.Kind != "primitive" && query.Kind != "procedural" && query.Kind != "composite" {
		return AssetQuery{}, fieldError("kind", `Invalid option: expected one of "primitive"|"procedural"|"composite"`)
	}
	if query.ReviewStatus != "" && query.ReviewStatus != "draft" && query.ReviewStatus != "pending" && query.ReviewStatus != "approved" && query.ReviewStatus != "rejected" {
		return AssetQuery{}, fieldError("reviewStatus", `Invalid option: expected one of "draft"|"pending"|"approved"|"rejected"`)
	}
	return query, nil
}

func parseScopedQuery(values url.Values) (PaginationQuery, string, string, string, string, *BodyError) {
	status, err := parseListStatus(values)
	if err != nil {
		return PaginationQuery{}, "", "", "", "", err
	}
	q, err := parseQueryText(values, "q", 120)
	if err != nil {
		return PaginationQuery{}, "", "", "", "", err
	}
	locale, err := parseQueryText(values, "locale", 15)
	if err != nil {
		return PaginationQuery{}, "", "", "", "", err
	}
	projectTypeID := strings.TrimSpace(values.Get("projectTypeId"))
	if projectTypeID != "" && !uuidPattern.MatchString(projectTypeID) {
		return PaginationQuery{}, "", "", "", "", fieldError("projectTypeId", "Invalid UUID")
	}
	return parsePagination(values), q, projectTypeID, status, locale, nil
}

func ParseMaterialQuery(values url.Values) (MaterialQuery, *BodyError) {
	page, q, id, status, locale, err := parseScopedQuery(values)
	return MaterialQuery{PaginationQuery: page, Q: q, ProjectTypeID: id, Status: status, Locale: locale}, err
}

func ParseEnvironmentQuery(values url.Values) (EnvironmentQuery, *BodyError) {
	page, q, id, status, locale, err := parseScopedQuery(values)
	return EnvironmentQuery{PaginationQuery: page, Q: q, ProjectTypeID: id, Status: status, Locale: locale}, err
}

func ParseLightQuery(values url.Values) (LightQuery, *BodyError) {
	page, q, id, status, locale, err := parseScopedQuery(values)
	return LightQuery{PaginationQuery: page, Q: q, ProjectTypeID: id, Status: status, Locale: locale}, err
}

func ParseThumbnailJobQuery(values url.Values) (ThumbnailJobQuery, *BodyError) {
	status := strings.TrimSpace(values.Get("status"))
	if status != "" && status != "queued" && status != "running" && status != "done" && status != "failed" {
		return ThumbnailJobQuery{}, fieldError("status", `Invalid option: expected one of "queued"|"running"|"done"|"failed"`)
	}
	entityType := strings.TrimSpace(values.Get("entityType"))
	if entityType != "" && !TranslationEntities[entityType].IsTranslationEntity() {
		return ThumbnailJobQuery{}, fieldError("entityType", "Invalid option")
	}
	return ThumbnailJobQuery{PaginationQuery: parsePagination(values), Status: status, EntityType: entityType}, nil
}

func (entity TranslationEntity) IsTranslationEntity() bool { return entity.Table != "" }

// ParseProjectTypeBody 解析创建请求；update 为 true 时按可选 PATCH 字段处理。
func ParseProjectTypeBody(object map[string]any, update bool) (ProjectTypeInput, ProjectTypePatch, *BodyError) {
	allowed := []string{"name", "description", "unit", "displayUnit", "gridSize", "config", "defaultScene", "coverUrl", "isActive", "sortOrder"}
	if !update {
		allowed = append(allowed, "code")
	}
	if err := rejectUnknown(object, allowed...); err != nil {
		return ProjectTypeInput{}, ProjectTypePatch{}, err
	}
	var input ProjectTypeInput
	var patch ProjectTypePatch
	if !update {
		code, err := projectTypeCode(object["code"], "code")
		if err != nil {
			return input, patch, err
		}
		input.Code = code
	}
	name, exists, err := stringField(object, "name", "", true, 1, 80, "名称不能为空", "")
	if err != nil {
		return input, patch, err
	}
	if !update && !exists {
		return input, patch, fieldError("name", "Invalid input: expected string, received undefined")
	}
	if exists {
		input.Name, patch.Name = name, &name
	}
	if value, set, err := nullableStringField(object, "description", "", 500); err != nil {
		return input, patch, err
	} else if set {
		input.Description, patch.Description, patch.DescriptionSet = value, value, true
	} else if !update {
		input.Description = nil
	}
	for _, key := range []string{"unit", "displayUnit"} {
		value, exists, err := stringField(object, key, "", true, 1, 16, "", "")
		if err != nil {
			return input, patch, err
		}
		if !update && !exists {
			return input, patch, fieldError(key, "Invalid input: expected string, received undefined")
		}
		if exists {
			if key == "unit" {
				input.Unit, patch.Unit = value, &value
			} else {
				input.DisplayUnit, patch.DisplayUnit = value, &value
			}
		}
	}
	if value, exists, err := numberField(object, "gridSize", "", 0.0001, 100000, 1, false); err != nil {
		return input, patch, err
	} else if exists {
		input.GridSize, patch.GridSize = value, &value
	} else if !update {
		input.GridSize = 1
	}
	if value, exists := object["config"]; exists {
		normalized, err := normalizeProjectTypeConfigValue(value, "config")
		if err != nil {
			return input, patch, err
		}
		input.Config, patch.Config, patch.ConfigSet = normalized, normalized, true
	} else if !update {
		input.Config, _ = normalizeProjectTypeConfigValue(nil, "config")
	}
	if value, exists := object["defaultScene"]; exists {
		normalized, err := normalizeDefaultSceneValue(value, "defaultScene")
		if err != nil {
			return input, patch, err
		}
		input.DefaultScene, patch.DefaultScene, patch.DefaultSceneSet = normalized, normalized, true
	} else if !update {
		input.DefaultScene, _ = normalizeDefaultSceneValue(nil, "defaultScene")
	}
	if value, set, err := nullableStringField(object, "coverUrl", "", 2048); err != nil {
		return input, patch, err
	} else if set {
		input.CoverURL, patch.CoverURL, patch.CoverURLSet = value, value, true
	}
	if value, exists, err := boolField(object, "isActive", "", true); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.IsActive = value
		if exists {
			patch.IsActive = &value
		}
	}
	if value, exists, err := intField(object, "sortOrder", "", 0, 9999, 0); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.SortOrder = value
		if exists {
			patch.SortOrder = &value
		}
	}
	if update {
		patch.FieldCount = len(object)
		if patch.FieldCount == 0 {
			return input, patch, newBodyError("至少提供一个可更新字段", nil)
		}
	}
	return input, patch, nil
}

func parseAssetCommon(object map[string]any, update bool) (AssetInput, AssetPatch, *BodyError) {
	if err := rejectUnknown(object, "key", "projectTypeId", "category", "name", "kind", "geometry", "materialId", "thumbnailUrl", "triangleCount", "familyKey", "variantParams", "tags", "isActive", "sortOrder", "reviewStatus", "reviewNote"); err != nil {
		return AssetInput{}, AssetPatch{}, err
	}
	var input AssetInput
	var patch AssetPatch
	if value, exists := object["key"]; exists || !update {
		key, err := catalogKey(value, "key")
		if err != nil {
			return input, patch, err
		}
		input.Key, patch.Key = key, &key
	}
	if value, set, err := nullableUUIDField(object, "projectTypeId", ""); err != nil {
		return input, patch, err
	} else if set {
		input.ProjectTypeID, patch.ProjectTypeID, patch.ProjectTypeIDSet = value, value, true
	}
	for _, key := range []string{"category", "name"} {
		empty := "分类不能为空"
		max := 40
		if key == "name" {
			empty, max = "名称不能为空", 80
		}
		value, exists, err := stringField(object, key, "", true, 1, max, empty, "")
		if err != nil {
			return input, patch, err
		}
		if !update && !exists {
			return input, patch, fieldError(key, "Invalid input: expected string, received undefined")
		}
		if exists {
			if key == "category" {
				input.Category, patch.Category = value, &value
			} else {
				input.Name, patch.Name = value, &value
			}
		}
	}
	if value, exists := object["kind"]; exists || !update {
		kind, _ := value.(string)
		if kind != "primitive" && kind != "procedural" && kind != "composite" {
			return input, patch, fieldError("kind", `Invalid option: expected one of "primitive"|"procedural"|"composite"`)
		}
		input.Kind, patch.Kind = kind, &kind
	}
	if value, exists := object["geometry"]; exists || !update {
		geometry, err := ParseGeometry(value)
		if err != nil {
			return input, patch, err
		}
		normalized := rawJSON(geometry.Raw)
		input.Geometry, patch.Geometry, patch.GeometrySet = normalized, normalized, true
	}
	if value, set, err := nullableUUIDField(object, "materialId", ""); err != nil {
		return input, patch, err
	} else if set {
		input.MaterialID, patch.MaterialID, patch.MaterialIDSet = value, value, true
	}
	if value, set, err := nullableStringField(object, "thumbnailUrl", "", 2048); err != nil {
		return input, patch, err
	} else if set {
		input.ThumbnailURL, patch.ThumbnailURL, patch.ThumbnailURLSet = value, value, true
	}
	if _, exists := object["triangleCount"]; exists {
		count, ok, err := intField(object, "triangleCount", "", 0, 100000000, 0)
		if err != nil {
			return input, patch, err
		}
		if ok {
			input.TriangleCount, patch.TriangleCount, patch.TriangleCountSet = &count, &count, true
		}
	}
	if value, set, err := nullableStringField(object, "familyKey", "", 120); err != nil {
		return input, patch, err
	} else if set {
		if value != nil {
			trimmed := strings.TrimSpace(*value)
			if trimmed == "" {
				return input, patch, fieldError("familyKey", "Too small: expected string to have >=1 characters")
			}
			value = &trimmed
		}
		input.FamilyKey, patch.FamilyKey, patch.FamilyKeySet = value, value, true
	}
	if value, exists := object["variantParams"]; exists {
		if _, err := objectValue(value, "variantParams"); err != nil {
			return input, patch, err
		}
		normalized := rawJSON(value)
		input.VariantParams, patch.VariantParams, patch.VariantParamsSet = normalized, normalized, true
	} else if !update {
		input.VariantParams = rawJSON(map[string]any{})
	}
	if value, exists := object["tags"]; exists {
		array, ok := value.([]any)
		if !ok {
			return input, patch, fieldError("tags", "Invalid input: expected array")
		}
		if len(array) > 24 {
			return input, patch, fieldError("tags", "Too big: expected array to have <=24 items")
		}
		tags := make([]string, 0, len(array))
		seen := map[string]bool{}
		for index, item := range array {
			text, ok := item.(string)
			text = strings.TrimSpace(strings.ToLower(text))
			if !ok || utf8.RuneCountInString(text) > 60 || !assetTagPattern.MatchString(text) {
				return input, patch, pathError("tags."+strconv.Itoa(index), "标签必须为 namespace:value 格式（小写）")
			}
			if seen[text] {
				return input, patch, newBodyError("标签不能重复", map[string]string{"tags": "标签不能重复"})
			}
			seen[text] = true
			tags = append(tags, text)
		}
		input.Tags, patch.Tags, patch.TagsSet = tags, tags, true
	} else if !update {
		input.Tags = []string{}
	}
	if value, exists, err := boolField(object, "isActive", "", true); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.IsActive = value
		if exists {
			patch.IsActive = &value
		}
	}
	if value, exists, err := intField(object, "sortOrder", "", 0, 9999, 0); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.SortOrder = value
		if exists {
			patch.SortOrder = &value
		}
	}
	if value, exists := object["reviewStatus"]; exists {
		status, _ := value.(string)
		if status != "draft" && status != "pending" && status != "approved" && status != "rejected" {
			return input, patch, fieldError("reviewStatus", "Invalid option")
		}
		patch.ReviewStatus = &status
	}
	if value, set, err := nullableStringField(object, "reviewNote", "", 500); err != nil {
		return input, patch, err
	} else if set {
		patch.ReviewNote, patch.ReviewNoteSet = value, true
	}
	if update && len(object) == 0 {
		return input, patch, newBodyError("至少提供一个可更新字段", nil)
	}
	patch.FieldCount = len(object)
	return input, patch, nil
}

func ParseAssetBody(object map[string]any, update bool) (AssetInput, AssetPatch, *BodyError) {
	input, patch, err := parseAssetCommon(object, update)
	if err != nil {
		return input, patch, err
	}
	if update && patch.ReviewStatus != nil && *patch.ReviewStatus == "rejected" && patch.ReviewNote == nil {
		return input, patch, fieldError("reviewNote", "驳回必须填写审核备注")
	}
	if !update && input.Geometry != nil {
		kind := geometryKind(input.Geometry)
		if kind != input.Kind {
			return input, patch, fieldError("kind", "kind 与 geometry.kind 不一致")
		}
	}
	if update && patch.GeometrySet {
		if patch.Kind != nil && *patch.Kind != geometryKind(patch.Geometry) {
			return input, patch, fieldError("kind", "kind 与 geometry.kind 不一致")
		}
		if patch.Key != nil && patch.Kind != nil {
			geometry, _ := ParseGeometry(decodeRawValue(patch.Geometry))
			_ = geometry
		}
	}
	return input, patch, nil
}

func geometryKind(raw json.RawMessage) string {
	value := decodeRawValue(raw)
	object, _ := value.(map[string]any)
	if object == nil {
		return "primitive"
	}
	kind, _ := object["kind"].(string)
	if kind == "" {
		kind = "primitive"
	}
	return kind
}

func parseMaterialBody(object map[string]any, update bool) (MaterialInput, MaterialPatch, *BodyError) {
	if err := rejectUnknown(object, "key", "projectTypeId", "name", "params", "thumbnailUrl", "isActive"); err != nil {
		return MaterialInput{}, MaterialPatch{}, err
	}
	var input MaterialInput
	var patch MaterialPatch
	if value, exists := object["key"]; exists || !update {
		key, err := catalogKey(value, "key")
		if err != nil {
			return input, patch, err
		}
		input.Key, patch.Key = key, &key
	}
	if value, set, err := nullableUUIDField(object, "projectTypeId", ""); err != nil {
		return input, patch, err
	} else if set {
		input.ProjectTypeID, patch.ProjectTypeID, patch.ProjectTypeIDSet = value, value, true
	}
	if name, exists, err := stringField(object, "name", "", true, 1, 80, "名称不能为空", ""); err != nil {
		return input, patch, err
	} else if exists {
		input.Name, patch.Name = name, &name
	} else if !update {
		return input, patch, fieldError("name", "Invalid input: expected string, received undefined")
	}
	if value, exists := object["params"]; exists {
		normalized, err := normalizeMaterialParamsValue(value, "params", false)
		if err != nil {
			return input, patch, err
		}
		input.Params, patch.Params, patch.ParamsSet = normalized, normalized, true
	} else if !update {
		input.Params, _ = normalizeMaterialParamsValue(map[string]any{}, "params", false)
	}
	if value, set, err := nullableStringField(object, "thumbnailUrl", "", 2048); err != nil {
		return input, patch, err
	} else if set {
		input.ThumbnailURL, patch.ThumbnailURL, patch.ThumbnailURLSet = value, value, true
	}
	if value, exists, err := boolField(object, "isActive", "", true); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.IsActive = value
		if exists {
			patch.IsActive = &value
		}
	}
	if update && len(object) == 0 {
		return input, patch, newBodyError("至少提供一个可更新字段", nil)
	}
	patch.FieldCount = len(object)
	return input, patch, nil
}

func ParseMaterialBody(object map[string]any, update bool) (MaterialInput, MaterialPatch, *BodyError) {
	return parseMaterialBody(object, update)
}

func ParseEnvironmentBody(object map[string]any, update bool) (EnvironmentInput, EnvironmentPatch, *BodyError) {
	if err := rejectUnknown(object, "key", "name", "projectTypeId", "config", "thumbnailUrl", "isActive", "sortOrder"); err != nil {
		return EnvironmentInput{}, EnvironmentPatch{}, err
	}
	var input EnvironmentInput
	var patch EnvironmentPatch
	if value, exists := object["key"]; exists || !update {
		key, err := catalogKey(value, "key")
		if err != nil {
			return input, patch, err
		}
		input.Key, patch.Key = key, &key
	}
	if name, exists, err := stringField(object, "name", "", true, 1, 80, "名称不能为空", ""); err != nil {
		return input, patch, err
	} else if exists {
		input.Name, patch.Name = name, &name
	} else if !update {
		return input, patch, fieldError("name", "Invalid input: expected string, received undefined")
	}
	if value, set, err := nullableUUIDField(object, "projectTypeId", ""); err != nil {
		return input, patch, err
	} else if set {
		input.ProjectTypeID, patch.ProjectTypeID, patch.ProjectTypeIDSet = value, value, true
	}
	if value, exists := object["config"]; exists {
		normalized, err := normalizeEnvironmentConfigValue(value, "config")
		if err != nil {
			return input, patch, err
		}
		input.Config, patch.Config, patch.ConfigSet = normalized, normalized, true
	} else if !update {
		input.Config, _ = normalizeEnvironmentConfigValue(map[string]any{}, "config")
	}
	if value, set, err := nullableStringField(object, "thumbnailUrl", "", 2048); err != nil {
		return input, patch, err
	} else if set {
		input.ThumbnailURL, patch.ThumbnailURL, patch.ThumbnailURLSet = value, value, true
	}
	if value, exists, err := boolField(object, "isActive", "", true); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.IsActive = value
		if exists {
			patch.IsActive = &value
		}
	}
	if value, exists, err := intField(object, "sortOrder", "", 0, 9999, 0); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.SortOrder = value
		if exists {
			patch.SortOrder = &value
		}
	}
	if update && len(object) == 0 {
		return input, patch, newBodyError("至少提供一个可更新字段", nil)
	}
	patch.FieldCount = len(object)
	return input, patch, nil
}

func ParseLightBody(object map[string]any, update bool) (LightInput, LightPatch, *BodyError) {
	if err := rejectUnknown(object, "key", "name", "projectTypeId", "kind", "config", "thumbnailUrl", "isActive", "sortOrder"); err != nil {
		return LightInput{}, LightPatch{}, err
	}
	var input LightInput
	var patch LightPatch
	if value, exists := object["key"]; exists || !update {
		key, err := catalogKey(value, "key")
		if err != nil {
			return input, patch, err
		}
		input.Key, patch.Key = key, &key
	}
	if name, exists, err := stringField(object, "name", "", true, 1, 80, "名称不能为空", ""); err != nil {
		return input, patch, err
	} else if exists {
		input.Name, patch.Name = name, &name
	} else if !update {
		return input, patch, fieldError("name", "Invalid input: expected string, received undefined")
	}
	if value, set, err := nullableUUIDField(object, "projectTypeId", ""); err != nil {
		return input, patch, err
	} else if set {
		input.ProjectTypeID, patch.ProjectTypeID, patch.ProjectTypeIDSet = value, value, true
	}
	if value, exists := object["kind"]; exists || !update {
		kind, _ := value.(string)
		if !lightKinds[kind] {
			return input, patch, fieldError("kind", "Invalid option")
		}
		input.Kind, patch.Kind = kind, &kind
	}
	if value, exists := object["config"]; exists {
		normalized, err := normalizeLightConfigValue(value, "config")
		if err != nil {
			return input, patch, err
		}
		input.Config, patch.Config, patch.ConfigSet = normalized, normalized, true
	} else if !update {
		return input, patch, fieldError("config", "Invalid input: expected object, received undefined")
	}
	if value, set, err := nullableStringField(object, "thumbnailUrl", "", 2048); err != nil {
		return input, patch, err
	} else if set {
		input.ThumbnailURL, patch.ThumbnailURL, patch.ThumbnailURLSet = value, value, true
	}
	if value, exists, err := boolField(object, "isActive", "", true); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.IsActive = value
		if exists {
			patch.IsActive = &value
		}
	}
	if value, exists, err := intField(object, "sortOrder", "", 0, 9999, 0); err != nil {
		return input, patch, err
	} else if exists || !update {
		input.SortOrder = value
		if exists {
			patch.SortOrder = &value
		}
	}
	if update && len(object) == 0 {
		return input, patch, newBodyError("至少提供一个可更新字段", nil)
	}
	patch.FieldCount = len(object)
	return input, patch, nil
}

func ParseTranslationBody(object map[string]any) (TranslationInput, *BodyError) {
	if err := rejectUnknown(object, "name", "description"); err != nil {
		return TranslationInput{}, err
	}
	name, err := requiredString(object, "name", 120, "名称不能为空")
	if err != nil {
		return TranslationInput{}, err
	}
	description, _, err := nullableStringField(object, "description", "", 1000)
	if err != nil {
		return TranslationInput{}, err
	}
	return TranslationInput{Name: name, Description: description}, nil
}

func ParseBatchTranslations(object map[string]any) ([]BatchTranslationItem, *BodyError) {
	if err := rejectUnknown(object, "translations"); err != nil {
		return nil, err
	}
	array, ok := object["translations"].([]any)
	if !ok || len(array) == 0 {
		return nil, fieldError("translations", "至少提供 1 条翻译")
	}
	if len(array) > 50 {
		return nil, fieldError("translations", "Too big: expected array to have <=50 items")
	}
	items := make([]BatchTranslationItem, 0, len(array))
	for index, value := range array {
		entry, ok := value.(map[string]any)
		if !ok {
			return nil, pathError("items."+strconv.Itoa(index), "Invalid input: expected object")
		}
		if err := rejectUnknown(entry, "locale", "name", "description"); err != nil {
			return nil, err
		}
		locale, err := languageCode(entry["locale"], "items."+strconv.Itoa(index)+".locale")
		if err != nil {
			return nil, err
		}
		name, err := requiredString(entry, "name", 120, "名称不能为空")
		if err != nil {
			return nil, err
		}
		description, _, err := nullableStringField(entry, "description", "", 1000)
		if err != nil {
			return nil, err
		}
		items = append(items, BatchTranslationItem{Locale: locale, Name: name, Description: description})
	}
	return items, nil
}

func ParseCreateThumbnailJobs(object map[string]any) (CreateThumbnailJobsInput, *BodyError) {
	if err := rejectUnknown(object, "entityType", "ids"); err != nil {
		return CreateThumbnailJobsInput{}, err
	}
	entityType, _ := object["entityType"].(string)
	if !TranslationEntities[entityType].IsTranslationEntity() {
		return CreateThumbnailJobsInput{}, fieldError("entityType", "Invalid option")
	}
	array, ok := object["ids"].([]any)
	if !ok || len(array) == 0 {
		return CreateThumbnailJobsInput{}, fieldError("ids", "至少提供 1 个 ID")
	}
	if len(array) > 200 {
		return CreateThumbnailJobsInput{}, fieldError("ids", "Too big: expected array to have <=200 items")
	}
	ids := make([]string, 0, len(array))
	for index, item := range array {
		id, _ := item.(string)
		if !uuidPattern.MatchString(id) {
			return CreateThumbnailJobsInput{}, pathError("ids."+strconv.Itoa(index), "Invalid UUID")
		}
		ids = append(ids, id)
	}
	return CreateThumbnailJobsInput{EntityType: entityType, IDs: ids}, nil
}

func ParseThumbnailJobPatch(object map[string]any) (ThumbnailJobPatch, *BodyError) {
	if err := rejectUnknown(object, "status", "error"); err != nil {
		return ThumbnailJobPatch{}, err
	}
	status, _ := object["status"].(string)
	if status != "queued" && status != "running" && status != "done" && status != "failed" {
		return ThumbnailJobPatch{}, fieldError("status", "Invalid option")
	}
	value, set, err := nullableStringField(object, "error", "", 2000)
	if err != nil {
		return ThumbnailJobPatch{}, err
	}
	return ThumbnailJobPatch{Status: status, Error: value, ErrorSet: set}, nil
}

func ParseManifestImport(object map[string]any) ([]any, bool, *BodyError) {
	if err := rejectUnknown(object, "manifests", "dryRun"); err != nil {
		return nil, false, err
	}
	array, ok := object["manifests"].([]any)
	if !ok || len(array) == 0 {
		return nil, false, fieldError("manifests", "至少提供 1 个 manifest")
	}
	if len(array) > 500 {
		return nil, false, fieldError("manifests", "Too big: expected array to have <=500 items")
	}
	dryRun, _, err := boolField(object, "dryRun", "", false)
	if err != nil {
		return nil, false, err
	}
	return array, dryRun, nil
}
