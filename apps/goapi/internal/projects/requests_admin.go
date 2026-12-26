package projects

import (
	"encoding/json"
	"net/url"
	"regexp"
	"strings"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
)

var catalogKeyPattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._-]*$`)

func catalogKey(object map[string]json.RawMessage, key string, required bool) (string, bool, *BodyError) {
	value, exists, err := readString(object, key, 80, required, "键至少 2 个字符")
	if err != nil {
		return "", exists, err
	}
	if !exists {
		return "", false, nil
	}
	if len([]rune(value)) < 2 {
		return "", true, fieldError(key, "键至少 2 个字符")
	}
	if !catalogKeyPattern.MatchString(value) {
		return "", true, fieldError(key, "键只能包含字母、数字、点、下划线与连字符")
	}
	return value, true, nil
}

func parseTemplateQuery(values url.Values) (content.SceneTemplateQuery, *BodyError) {
	page, limit, err := parsePage(values, "q", "projectTypeId", "status", "locale")
	if err != nil {
		return content.SceneTemplateQuery{}, err
	}
	q, err := queryText(values, "q", 120)
	if err != nil {
		return content.SceneTemplateQuery{}, err
	}
	locale, err := queryText(values, "locale", 15)
	if err != nil {
		return content.SceneTemplateQuery{}, err
	}
	projectTypeID := strings.TrimSpace(values.Get("projectTypeId"))
	if projectTypeID != "" && !uuidPattern.MatchString(projectTypeID) {
		return content.SceneTemplateQuery{}, fieldError("projectTypeId", "Invalid UUID")
	}
	status := strings.TrimSpace(values.Get("status"))
	if status == "" {
		status = "all"
	}
	if !enumValue(status, "all", "active", "inactive") {
		return content.SceneTemplateQuery{}, fieldError("status", "Invalid option")
	}
	return content.SceneTemplateQuery{PaginationQuery: content.PaginationQuery{Page: page, Limit: limit}, Q: q, ProjectTypeID: projectTypeID, Status: status, Locale: locale}, nil
}

func parseTemplateBody(object map[string]json.RawMessage, update bool) (content.SceneTemplateInput, content.SceneTemplatePatch, *BodyError) {
	allowed := []string{"key", "projectTypeId", "name", "description", "scene", "schemaVersion", "thumbnailUrl", "isDefault", "isActive", "sortOrder"}
	if err := rejectUnknown(object, allowed...); err != nil {
		return content.SceneTemplateInput{}, content.SceneTemplatePatch{}, err
	}
	var input content.SceneTemplateInput
	var patch content.SceneTemplatePatch
	key, keySet, err := catalogKey(object, "key", !update)
	if err != nil {
		return input, patch, err
	}
	if keySet {
		input.Key, patch.Key = key, &key
	}
	projectTypeID, typeSet, err := readString(object, "projectTypeId", 120, !update, "Invalid input")
	if err != nil {
		return input, patch, err
	}
	if typeSet {
		if !uuidPattern.MatchString(projectTypeID) {
			return input, patch, fieldError("projectTypeId", "Invalid UUID")
		}
		input.ProjectTypeID, patch.ProjectTypeID = projectTypeID, &projectTypeID
	}
	name, nameSet, err := readString(object, "name", 120, !update, "名称不能为空")
	if err != nil {
		return input, patch, err
	}
	if nameSet {
		input.Name, patch.Name = name, &name
	}
	description, descriptionSet, err := readNullableString(object, "description", 2000)
	if err != nil {
		return input, patch, err
	}
	input.Description, patch.Description, patch.DescriptionSet = description, description, descriptionSet
	scene, sceneSet, err := readScene(object, "scene", !update)
	if err != nil {
		return input, patch, err
	}
	input.Scene, patch.Scene, patch.SceneSet = scene, scene, sceneSet
	version, versionSet, err := readInt(object, "schemaVersion", 2, 3)
	if err != nil {
		return input, patch, err
	}
	if !update && !versionSet {
		version = 3
	}
	input.SchemaVersion = version
	if versionSet {
		patch.SchemaVersion = &version
	}
	thumbnail, thumbnailSet, err := readNullableString(object, "thumbnailUrl", 2048)
	if err != nil {
		return input, patch, err
	}
	input.ThumbnailURL, patch.ThumbnailURL, patch.ThumbnailURLSet = thumbnail, thumbnail, thumbnailSet
	isDefault, defaultSet, err := readBool(object, "isDefault", false)
	if err != nil {
		return input, patch, err
	}
	input.IsDefault = isDefault
	if defaultSet {
		patch.IsDefault = &isDefault
	}
	isActive, activeSet, err := readBool(object, "isActive", true)
	if err != nil {
		return input, patch, err
	}
	input.IsActive = isActive
	if activeSet {
		patch.IsActive = &isActive
	}
	sortOrder, sortSet, err := readInt(object, "sortOrder", 0, 9999)
	if err != nil {
		return input, patch, err
	}
	input.SortOrder = sortOrder
	if sortSet {
		patch.SortOrder = &sortOrder
	}
	patch.FieldCount = len(object)
	if update && len(object) == 0 {
		return input, patch, bodyError("至少提供一个可更新字段", nil)
	}
	return input, patch, nil
}

func parseAssetModelQuery(values url.Values) (AssetModelQuery, *BodyError) {
	page, limit, err := parsePage(values, "q", "format", "status")
	if err != nil {
		return AssetModelQuery{}, err
	}
	q, err := queryText(values, "q", 120)
	if err != nil {
		return AssetModelQuery{}, err
	}
	format := strings.TrimSpace(values.Get("format"))
	if format == "" {
		format = "all"
	}
	if !enumValue(format, "all", "glb", "gltf", "obj", "stl") {
		return AssetModelQuery{}, fieldError("format", "Invalid option")
	}
	status := strings.TrimSpace(values.Get("status"))
	if status == "" {
		status = "all"
	}
	if !enumValue(status, "all", "active", "inactive") {
		return AssetModelQuery{}, fieldError("status", "Invalid option")
	}
	return AssetModelQuery{Page: page, Limit: limit, Q: q, Format: format, Status: status}, nil
}

func parseAssetModelPatch(object map[string]json.RawMessage) (AssetModelPatch, *BodyError) {
	if err := rejectUnknown(object, "key", "name", "license", "licenseUrl", "vendor", "thumbnailUrl", "isActive"); err != nil {
		return AssetModelPatch{}, err
	}
	var patch AssetModelPatch
	key, exists, err := catalogKey(object, "key", false)
	if err != nil {
		return patch, err
	}
	if exists {
		patch.Key = &key
	}
	name, exists, err := readString(object, "name", 160, false, "名称不能为空")
	if err != nil {
		return patch, err
	}
	if exists {
		patch.Name = &name
	}
	for _, item := range []struct {
		key   string
		max   int
		value **string
		set   *bool
	}{{"license", 80, &patch.License, &patch.LicenseSet}, {"licenseUrl", 2048, &patch.LicenseURL, &patch.LicenseURLSet}, {"vendor", 160, &patch.Vendor, &patch.VendorSet}, {"thumbnailUrl", 2048, &patch.ThumbnailURL, &patch.ThumbnailURLSet}} {
		value, set, err := readNullableString(object, item.key, item.max)
		if err != nil {
			return patch, err
		}
		*item.value, *item.set = value, set
	}
	active, exists, err := readBool(object, "isActive", false)
	if err != nil {
		return patch, err
	}
	if exists {
		patch.IsActive = &active
	}
	if len(object) == 0 {
		return patch, bodyError("至少提供一个可更新字段", nil)
	}
	return patch, nil
}

func parseAdminModelQuery(values url.Values) (AdminModelQuery, *BodyError) {
	page, limit, err := parsePage(values, "q", "projectId", "format", "status")
	if err != nil {
		return AdminModelQuery{}, err
	}
	q, err := queryText(values, "q", 120)
	if err != nil {
		return AdminModelQuery{}, err
	}
	projectID := strings.TrimSpace(values.Get("projectId"))
	if projectID != "" && !uuidPattern.MatchString(projectID) {
		return AdminModelQuery{}, fieldError("projectId", "Invalid UUID")
	}
	format, status := strings.TrimSpace(values.Get("format")), strings.TrimSpace(values.Get("status"))
	if format == "" {
		format = "all"
	}
	if status == "" {
		status = "all"
	}
	if !enumValue(format, "all", "glb", "gltf", "obj", "stl") {
		return AdminModelQuery{}, fieldError("format", "Invalid option")
	}
	if !enumValue(status, "all", "ready", "missing", "failed") {
		return AdminModelQuery{}, fieldError("status", "Invalid option")
	}
	return AdminModelQuery{Page: page, Limit: limit, Q: q, ProjectID: projectID, Format: format, Status: status}, nil
}

func parseAdminProjectQuery(values url.Values) (content.AdminProjectQuery, *BodyError) {
	// 与当前生效的 admin.ts 一致：locale 不在严格查询 Schema 中。
	page, limit, err := parsePage(values, "q", "owner", "status", "visibility", "projectTypeId", "featured")
	if err != nil {
		return content.AdminProjectQuery{}, err
	}
	q, err := queryText(values, "q", 120)
	if err != nil {
		return content.AdminProjectQuery{}, err
	}
	owner, err := queryText(values, "owner", 120)
	if err != nil {
		return content.AdminProjectQuery{}, err
	}
	status, visibility, featured := strings.TrimSpace(values.Get("status")), strings.TrimSpace(values.Get("visibility")), strings.TrimSpace(values.Get("featured"))
	if status == "" {
		status = "all"
	}
	if visibility == "" {
		visibility = "all"
	}
	if featured == "" {
		featured = "all"
	}
	if !enumValue(status, "all", "draft", "published", "archived") {
		return content.AdminProjectQuery{}, fieldError("status", "Invalid option")
	}
	if !enumValue(visibility, "all", "private", "unlisted", "public") {
		return content.AdminProjectQuery{}, fieldError("visibility", "Invalid option")
	}
	if !enumValue(featured, "all", "true", "false") {
		return content.AdminProjectQuery{}, fieldError("featured", "Invalid option")
	}
	projectTypeID := strings.TrimSpace(values.Get("projectTypeId"))
	if projectTypeID != "" && !uuidPattern.MatchString(projectTypeID) {
		return content.AdminProjectQuery{}, fieldError("projectTypeId", "Invalid UUID")
	}
	return content.AdminProjectQuery{PaginationQuery: content.PaginationQuery{Page: page, Limit: limit}, Q: q, Owner: owner, Status: status, Visibility: visibility, ProjectTypeID: projectTypeID, Featured: featured}, nil
}

func parseFeatured(object map[string]json.RawMessage) (content.FeaturedPatch, *BodyError) {
	if err := rejectUnknown(object, "featured", "featuredSort"); err != nil {
		return content.FeaturedPatch{}, err
	}
	var patch content.FeaturedPatch
	featured, exists, err := readBool(object, "featured", false)
	if err != nil {
		return patch, err
	}
	if exists {
		patch.Featured = &featured
	}
	sort, exists, err := readInt(object, "featuredSort", -9999, 9999)
	if err != nil {
		return patch, err
	}
	if exists {
		patch.FeaturedSort = &sort
	}
	return patch, nil
}
