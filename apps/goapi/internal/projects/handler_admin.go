package projects

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	modelparser "github.com/whoitao/snap3d/apps/goapi/internal/model"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

func (h *Handler) displayLocale(c *gin.Context, requested string) (string, error) {
	return h.content.ResolveLocale(c.Request.Context(), requested, c.GetHeader("Accept-Language"))
}

func (h *Handler) listSceneTemplates(c *gin.Context) {
	query, bodyErr := parseTemplateQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c, query.Locale)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	items, total, err := h.content.ListSceneTemplates(c.Request.Context(), query, locale)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total)})
}

func (h *Handler) createSceneTemplate(c *gin.Context) {
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	input, _, bodyErr := parseTemplateBody(object, false)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), input.ProjectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil {
		h.failBody(c, fieldError("projectTypeId", "项目类型不存在"))
		return
	}
	normalized, checked := validateProjectScene(input.Scene, projectType, input.SchemaVersion)
	if checked != nil {
		h.failCheck(c, *checked)
		return
	}
	input.Scene = normalized
	existing, err := h.content.FindSceneTemplateByKey(c.Request.Context(), input.Key)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if existing != nil {
		fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模板键已存在", map[string]string{"key": "模板键已存在"}, nil)
		return
	}
	locale, err := h.displayLocale(c, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	created, err := h.content.CreateSceneTemplate(c.Request.Context(), input, locale)
	if content.IsUniqueViolation(err) {
		fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模板键或默认模板冲突：该类型已有默认模板", map[string]string{"isDefault": "该类型已有默认模板"}, nil)
		return
	}
	if err != nil {
		internal(c, h.now, err)
		return
	}
	writeAudit(c, h.auditStore, "scene_template.create", "scene_template", created.ID, gin.H{"key": created.Key, "projectTypeId": created.ProjectTypeID})
	success(c, h.now, http.StatusCreated, created)
}

func (h *Handler) updateSceneTemplate(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.failBody(c, bodyError("id 必须是 UUID", nil))
		return
	}
	existing, err := h.content.FindSceneTemplateByID(c.Request.Context(), id, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if existing == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	_, patch, bodyErr := parseTemplateBody(object, true)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if patch.Key != nil {
		duplicate, err := h.content.FindSceneTemplateByKey(c.Request.Context(), *patch.Key)
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模板键已存在", map[string]string{"key": "模板键已存在"}, nil)
			return
		}
	}
	projectTypeID := existing.ProjectTypeID
	if patch.ProjectTypeID != nil {
		projectTypeID = *patch.ProjectTypeID
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), projectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil {
		h.failBody(c, fieldError("projectTypeId", "项目类型不存在"))
		return
	}
	if patch.SceneSet {
		version := existing.SchemaVersion
		if patch.SchemaVersion != nil {
			version = *patch.SchemaVersion
		}
		normalized, checked := validateProjectScene(patch.Scene, projectType, version)
		if checked != nil {
			h.failCheck(c, *checked)
			return
		}
		patch.Scene = normalized
	}
	locale, err := h.displayLocale(c, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	updated, err := h.content.UpdateSceneTemplate(c.Request.Context(), id, patch, locale)
	if content.IsUniqueViolation(err) {
		fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模板键或默认模板冲突：该类型已有默认模板", map[string]string{"isDefault": "该类型已有默认模板"}, nil)
		return
	}
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if updated == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	writeAudit(c, h.auditStore, "scene_template.update", "scene_template", id, gin.H{"key": updated.Key, "fields": sortedRawKeys(object)})
	success(c, h.now, http.StatusOK, updated)
}

func sortedRawKeys(object map[string]json.RawMessage) []string {
	keys := make([]string, 0, len(object))
	for key := range object {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func multipartText(c *gin.Context, key string) *string {
	values, exists := c.Request.MultipartForm.Value[key]
	if !exists || len(values) == 0 {
		return nil
	}
	value := strings.TrimSpace(values[0])
	if value == "" {
		return nil
	}
	return &value
}

func multipartBool(c *gin.Context, key string, fallback bool) bool {
	value := multipartText(c, key)
	if value == nil {
		return fallback
	}
	switch strings.ToLower(*value) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func (h *Handler) listAssetModels(c *gin.Context) {
	query, bodyErr := parseAssetModelQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	items, total, err := h.assetModels.ListAssetModels(c.Request.Context(), query)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total)})
}

func (h *Handler) createAssetModel(c *gin.Context) {
	form, bodyErr := multipart(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	object := map[string]json.RawMessage{}
	for _, key := range []string{"key", "name", "license", "licenseUrl", "vendor"} {
		if value := multipartText(c, key); value != nil {
			encoded, _ := json.Marshal(*value)
			object[key] = encoded
		} else if key == "key" || key == "name" {
			object[key] = json.RawMessage(`""`)
		}
	}
	active, _ := json.Marshal(multipartBool(c, "isActive", true))
	object["isActive"] = active
	key, _, keyErr := catalogKey(object, "key", true)
	if keyErr != nil {
		h.failBody(c, keyErr)
		return
	}
	name, _, nameErr := readString(object, "name", 160, true, "名称不能为空")
	if nameErr != nil {
		h.failBody(c, nameErr)
		return
	}
	license, _, licenseErr := readNullableString(object, "license", 80)
	if licenseErr != nil {
		h.failBody(c, licenseErr)
		return
	}
	licenseURL, _, licenseURLErr := readNullableString(object, "licenseUrl", 2048)
	if licenseURLErr != nil {
		h.failBody(c, licenseURLErr)
		return
	}
	vendor, _, vendorErr := readNullableString(object, "vendor", 160)
	if vendorErr != nil {
		h.failBody(c, vendorErr)
		return
	}
	existing, err := h.assetModels.FindAssetModelByKey(c.Request.Context(), key)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if existing != nil {
		fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模型键已存在", map[string]string{"key": "模型键已存在"}, nil)
		return
	}
	if form.File == nil {
		h.failBody(c, fieldError("file", "缺少 file 字段"))
		return
	}
	if len(form.Data) > content.MaxModelUploadBytes {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "模型不能超过 4 MB", map[string]string{"file": "模型不能超过 4 MB"}, nil)
		return
	}
	format := modelparser.DetectFormat(form.Filename, form.ContentType)
	if format == "" {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, "仅支持 GLB / glTF / OBJ / STL", map[string]string{"file": "仅支持 GLB / glTF / OBJ / STL"}, nil)
		return
	}
	info, err := modelparser.InspectManifest(form.Data, format)
	if err != nil {
		modelValidationFailure(c, h.now, err)
		return
	}
	if info.MeshCount > 50 || len(info.Nodes) > 50 {
		message := fmt.Sprintf("模型 mesh 数量 %d 超过上限 50", max(info.MeshCount, len(info.Nodes)))
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeValidationFailed, message, map[string]string{"file": "mesh 数量超过上限 50"}, nil)
		return
	}
	var projectTypeID *string
	if value := multipartText(c, "projectTypeId"); value != nil {
		if !uuidPattern.MatchString(*value) {
			h.failBody(c, fieldError("projectTypeId", "projectTypeId 必须是 UUID"))
			return
		}
		projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), *value, "")
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if projectType == nil {
			h.failBody(c, fieldError("projectTypeId", "项目类型不存在"))
			return
		}
		projectTypeID = value
	}
	var materialID *string
	if value := multipartText(c, "materialId"); value != nil {
		if !uuidPattern.MatchString(*value) {
			h.failBody(c, fieldError("materialId", "materialId 必须是 UUID"))
			return
		}
		material, err := h.content.FindMaterialByID(c.Request.Context(), *value, "")
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if material == nil {
			h.failBody(c, fieldError("materialId", "默认材质不存在"))
			return
		}
		materialID = value
	}
	category := "model"
	if value := multipartText(c, "category"); value != nil {
		category = *value
	}
	if runes := []rune(category); len(runes) > 40 {
		category = string(runes[:40])
	}
	manifest, _ := json.Marshal(info)
	path, err := h.storage.UploadAssetModel(form.Data, string(format))
	if err != nil {
		internalWithMessage(c, h.now, err, "模型上传失败")
		return
	}
	actor := h.user(c).ID
	recorded, err := h.assetModels.RecordAssetModel(c.Request.Context(), RecordAssetModelInput{Key: key, Name: name, Format: string(format), Path: path, Bytes: int64(len(form.Data)), TriangleCount: info.TriangleCount, VertexCount: info.VertexCount, MeshCount: max(info.MeshCount, len(info.Nodes)), Manifest: manifest, License: license, LicenseURL: licenseURL, Vendor: vendor, IsActive: multipartBool(c, "isActive", true), CreatedBy: &actor})
	if err != nil {
		_ = h.storage.RemoveModel(path)
		internalWithMessage(c, h.now, err, "模型上传失败")
		return
	}
	var draft *content.AssetPresetView
	if multipartBool(c, "createDraft", true) {
		existingAsset, err := h.content.FindAssetByKey(c.Request.Context(), key)
		if err != nil {
			_ = h.assetModels.RemoveAssetModel(c.Request.Context(), recorded.ID)
			_ = h.storage.RemoveModel(path)
			internalWithMessage(c, h.now, err, "模型上传失败")
			return
		}
		if existingAsset == nil && len(info.Nodes) > 0 {
			nodes := make([]gin.H, 0, min(50, len(info.Nodes)))
			for index, node := range info.Nodes[:min(50, len(info.Nodes))] {
				nameRunes := []rune(node.Name)
				if len(nameRunes) > 120 {
					node.Name = string(nameRunes[:120])
				}
				nodes = append(nodes, gin.H{"id": fmt.Sprintf("n_%d", index+1), "name": node.Name, "parentId": nil, "type": "mesh", "transform": gin.H{"position": node.Position, "rotation": node.Rotation, "scale": node.Scale}, "geometry": gin.H{"kind": "model", "modelId": recorded.ID, "meshKey": node.MeshKey}, "visible": true, "castShadow": true, "receiveShadow": true})
			}
			geometry, _ := json.Marshal(gin.H{"kind": "composite", "nodes": nodes})
			triangles := info.TriangleCount
			draft, err = h.content.CreateAsset(c.Request.Context(), content.AssetInput{Key: key, ProjectTypeID: projectTypeID, Category: category, Name: name, Kind: "composite", Geometry: geometry, MaterialID: materialID, TriangleCount: &triangles, VariantParams: json.RawMessage(`{}`), Tags: []string{}, IsActive: recorded.IsActive}, "zh-CN")
			if err != nil {
				_ = h.assetModels.RemoveAssetModel(c.Request.Context(), recorded.ID)
				_ = h.storage.RemoveModel(path)
				internalWithMessage(c, h.now, err, "模型上传失败")
				return
			}
		}
	}
	writeAudit(c, h.auditStore, "asset.create", "asset_model", recorded.ID, gin.H{"key": recorded.Key, "name": recorded.Name, "draftAssetId": assetID(draft)})
	success(c, h.now, http.StatusCreated, gin.H{"model": recorded, "draftAsset": draft})
}

func assetID(asset *content.AssetPresetView) any {
	if asset == nil {
		return nil
	}
	return asset.ID
}

func (h *Handler) updateAssetModel(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.failBody(c, bodyError("id 必须是 UUID", nil))
		return
	}
	existing, err := h.assetModels.FindAssetModel(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if existing == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	patch, bodyErr := parseAssetModelPatch(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if patch.Key != nil && *patch.Key != existing.Key {
		duplicate, err := h.assetModels.FindAssetModelByKey(c.Request.Context(), *patch.Key)
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "模型键已存在", map[string]string{"key": "模型键已存在"}, nil)
			return
		}
	}
	updated, err := h.assetModels.UpdateAssetModel(c.Request.Context(), id, patch)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if updated == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, updated)
}

func (h *Handler) listAdminModels(c *gin.Context) {
	query, bodyErr := parseAdminModelQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	items, total, err := h.models.ListAdminModels(c.Request.Context(), query)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total)})
}

func (h *Handler) deleteAdminModel(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	removed, err := h.models.DeleteAdminModel(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if removed == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	if h.storage != nil && removed.StoragePath != "" {
		_ = h.storage.RemoveModel(removed.StoragePath)
	}
	writeAudit(c, h.auditStore, "model.delete", "project_model", id, gin.H{"projectId": removed.ProjectID, "name": removed.Name, "storagePath": removed.StoragePath})
	success(c, h.now, http.StatusOK, nil)
}

func (h *Handler) listAdminProjects(c *gin.Context) {
	query, bodyErr := parseAdminProjectQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	items, total, err := h.content.ListAdminProjects(c.Request.Context(), query, locale)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total)})
}

func (h *Handler) getAdminProject(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.content.FindAdminProjectByID(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, project)
}

func (h *Handler) unpublishAdminProject(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.content.UnpublishAdminProject(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	writeAudit(c, h.auditStore, "project.unpublish", "project", id, gin.H{"name": project.Name})
	success(c, h.now, http.StatusOK, project)
}

func (h *Handler) featureAdminProject(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	patch, bodyErr := parseFeatured(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	project, err := h.content.UpdateFeaturedProject(c.Request.Context(), id, patch)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	writeAudit(c, h.auditStore, "project.feature", "project", id, gin.H{"featured": patch.Featured, "featuredSort": patch.FeaturedSort})
	success(c, h.now, http.StatusOK, project)
}

func (h *Handler) showcaseStats(c *gin.Context) {
	stats, err := h.content.ShowcaseStats(c.Request.Context())
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, stats)
}
