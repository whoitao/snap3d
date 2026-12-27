package projects

import (
	"encoding/json"
	"net/url"
	"strings"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
)

func parseProjectListQuery(values url.Values) (ListQuery, *BodyError) {
	page, limit, err := parsePage(values, "q", "projectTypeId", "status")
	if err != nil {
		return ListQuery{}, err
	}
	q, err := queryText(values, "q", 120)
	if err != nil {
		return ListQuery{}, err
	}
	projectTypeID := strings.TrimSpace(values.Get("projectTypeId"))
	if projectTypeID != "" && !uuidPattern.MatchString(projectTypeID) {
		return ListQuery{}, fieldError("projectTypeId", "Invalid UUID")
	}
	status := strings.TrimSpace(values.Get("status"))
	if status == "" {
		status = "all"
	}
	if !enumValue(status, "all", "draft", "published", "archived") {
		return ListQuery{}, fieldError("status", "Invalid option")
	}
	return ListQuery{Page: page, Limit: limit, Q: q, ProjectTypeID: projectTypeID, Status: status}, nil
}

func parseCreateProject(object map[string]json.RawMessage) (CreateInput, *BodyError) {
	if err := rejectUnknown(object, "name", "projectTypeId", "description", "scene"); err != nil {
		return CreateInput{}, err
	}
	name, _, err := readString(object, "name", 120, true, "项目名称不能为空")
	if err != nil {
		return CreateInput{}, err
	}
	projectTypeID, _, err := readString(object, "projectTypeId", 120, true, "请选择项目类型")
	if err != nil {
		return CreateInput{}, err
	}
	if !uuidPattern.MatchString(projectTypeID) {
		return CreateInput{}, fieldError("projectTypeId", "请选择项目类型")
	}
	description, _, err := readNullableString(object, "description", 2000)
	if err != nil {
		return CreateInput{}, err
	}
	scene, _, err := readScene(object, "scene", false)
	if err != nil {
		return CreateInput{}, err
	}
	return CreateInput{Name: name, ProjectTypeID: projectTypeID, Description: description, Scene: scene}, nil
}

func parseUpdateProject(object map[string]json.RawMessage) (UpdateInput, *BodyError) {
	if err := rejectUnknown(object, "name", "description", "scene", "allowSceneShrink"); err != nil {
		return UpdateInput{}, err
	}
	var input UpdateInput
	name, exists, err := readString(object, "name", 120, false, "项目名称不能为空")
	if err != nil {
		return input, err
	}
	if exists {
		input.Name = &name
	}
	description, descriptionSet, err := readNullableString(object, "description", 2000)
	if err != nil {
		return input, err
	}
	input.Description, input.DescriptionSet = description, descriptionSet
	scene, sceneSet, err := readScene(object, "scene", false)
	if err != nil {
		return input, err
	}
	input.Scene = scene
	if !exists && !descriptionSet && !sceneSet {
		return input, bodyError("至少提供一个可更新字段", nil)
	}
	allow, _, err := readBool(object, "allowSceneShrink", false)
	if err != nil {
		return input, err
	}
	input.AllowSceneShrink = allow
	return input, nil
}

type publishInput struct {
	Visibility   string
	ThumbnailURL *string
	ThumbnailSet bool
}

func parsePublish(object map[string]json.RawMessage) (publishInput, *BodyError) {
	if err := rejectUnknown(object, "visibility", "thumbnailUrl"); err != nil {
		return publishInput{}, err
	}
	visibility, exists, err := readString(object, "visibility", 20, false, "")
	if err != nil {
		return publishInput{}, err
	}
	if !exists {
		visibility = "unlisted"
	}
	if !enumValue(visibility, "unlisted", "public") {
		return publishInput{}, fieldError("visibility", "Invalid option")
	}
	thumbnail, set, err := readNullableString(object, "thumbnailUrl", 2048)
	if err != nil {
		return publishInput{}, err
	}
	if set && thumbnail != nil && *thumbnail == "" {
		return publishInput{}, fieldError("thumbnailUrl", "Too small: expected string to have >=1 characters")
	}
	return publishInput{Visibility: visibility, ThumbnailURL: thumbnail, ThumbnailSet: set}, nil
}

func parseShare(object map[string]json.RawMessage) (*time.Time, *BodyError) {
	if err := rejectUnknown(object, "expiresAt"); err != nil {
		return nil, err
	}
	expires, _, err := readNullableString(object, "expiresAt", 120)
	if err != nil {
		return nil, err
	}
	if expires == nil {
		return nil, nil
	}
	if *expires == "" {
		return nil, fieldError("expiresAt", "Too small: expected string to have >=1 characters")
	}
	parsed, parseErr := time.Parse(time.RFC3339, *expires)
	if parseErr != nil {
		return nil, fieldError("expiresAt", "有效期必须是合法的 ISO 时间")
	}
	return &parsed, nil
}

func parseSharePatch(object map[string]json.RawMessage) (SharePatch, *BodyError) {
	var patch SharePatch
	if err := rejectUnknown(object, "allowMultiplayer", "maxPlayers"); err != nil {
		return patch, err
	}
	allow, allowSet, err := readBool(object, "allowMultiplayer", false)
	if err != nil {
		return patch, err
	}
	if allowSet {
		patch.AllowMultiplayer = &allow
	}
	maxPlayers, maxSet, err := readInt(object, "maxPlayers", 1, 20)
	if err != nil {
		return patch, err
	}
	if maxSet {
		patch.MaxPlayers = &maxPlayers
	}
	if !allowSet && !maxSet {
		return patch, bodyError("至少提供一个可更新字段", nil)
	}
	return patch, nil
}

type userAssetInput struct {
	ProjectID   string
	Name        string
	Description *string
	Category    string
	Geometry    json.RawMessage
	Thumbnail   *string
}

func parseUserAsset(object map[string]json.RawMessage) (userAssetInput, *BodyError) {
	var input userAssetInput
	if err := rejectUnknown(object, "projectId", "rootId", "name", "description", "category", "geometry", "thumbnail"); err != nil {
		return input, err
	}
	projectID, _, err := readString(object, "projectId", 120, true, "Invalid input")
	if err != nil || !uuidPattern.MatchString(projectID) {
		if err != nil {
			return input, err
		}
		return input, fieldError("projectId", "Invalid UUID")
	}
	if _, _, err := readString(object, "rootId", 40, true, "Invalid input"); err != nil {
		return input, err
	}
	name, _, err := readString(object, "name", 120, true, "名称不能为空")
	if err != nil {
		return input, err
	}
	description, _, err := readNullableString(object, "description", 500)
	if err != nil {
		return input, err
	}
	category, _, err := readString(object, "category", 40, true, "分类不能为空")
	if err != nil {
		return input, err
	}
	geometry, _, err := readScene(object, "geometry", true)
	if err != nil {
		return input, err
	}
	thumbnail, _, err := readNullableString(object, "thumbnail", 43845)
	if err != nil {
		return input, err
	}
	return userAssetInput{ProjectID: projectID, Name: name, Description: description, Category: category, Geometry: geometry, Thumbnail: thumbnail}, nil
}

func parseUserAssetQuery(values url.Values) (content.UserAssetQuery, *BodyError) {
	page, limit, err := parsePage(values, "projectTypeId", "reviewStatus")
	if err != nil {
		return content.UserAssetQuery{}, err
	}
	projectTypeID := strings.TrimSpace(values.Get("projectTypeId"))
	if projectTypeID != "" && !uuidPattern.MatchString(projectTypeID) {
		return content.UserAssetQuery{}, fieldError("projectTypeId", "Invalid UUID")
	}
	reviewStatus := strings.TrimSpace(values.Get("reviewStatus"))
	if reviewStatus != "" && !enumValue(reviewStatus, "draft", "pending", "approved", "rejected") {
		return content.UserAssetQuery{}, fieldError("reviewStatus", "Invalid option")
	}
	return content.UserAssetQuery{PaginationQuery: content.PaginationQuery{Page: page, Limit: limit}, ProjectTypeID: projectTypeID, ReviewStatus: reviewStatus}, nil
}
