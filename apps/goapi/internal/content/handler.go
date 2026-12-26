package content

import (
	"io"
	"log"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
	"github.com/whoitao/snap3d/apps/goapi/internal/server/middleware"
)

const (
	thumbnailMaxBytes = 32 * 1024
	textureMaxBytes   = 4 * 1024 * 1024
)

type Options struct {
	Store           Store
	AuditStore      auth.Store
	Storage         *StorageClient
	Now             func() time.Time
	AdminMiddleware []gin.HandlerFunc
}

type Handler struct {
	store           Store
	auditStore      auth.Store
	storage         *StorageClient
	now             func() time.Time
	adminMiddleware []gin.HandlerFunc
}

func NewHandler(options Options) *Handler {
	now := options.Now
	if now == nil {
		now = time.Now
	}
	return &Handler{store: options.Store, auditStore: options.AuditStore, storage: options.Storage, now: now, adminMiddleware: options.AdminMiddleware}
}

type pagination struct {
	Page       int `json:"page"`
	Limit      int `json:"limit"`
	Total      int `json:"total"`
	TotalPages int `json:"totalPages"`
}

func buildPagination(page, limit, total int) pagination {
	totalPages := 0
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}
	return pagination{Page: page, Limit: limit, Total: total, TotalPages: totalPages}
}

func (h *Handler) success(c *gin.Context, status int, data any) {
	c.JSON(status, response.OKAt(data, h.now()))
}

func (h *Handler) fail(c *gin.Context, status, code int, message string, fields map[string]string) {
	if message != "" {
		var data *response.FailureData
		if fields != nil {
			data = &response.FailureData{Fields: fields}
		}
		c.JSON(status, response.FailAt(code, message, data, h.now()))
		return
	}
	var data *response.FailureData
	if fields != nil {
		data = &response.FailureData{Fields: fields}
	}
	c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), data, h.now()))
}

func (h *Handler) bodyError(c *gin.Context, err *BodyError) {
	h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, err.Message, err.Fields)
}

func (h *Handler) internal(c *gin.Context, err error) {
	if err != nil {
		log.Printf("[snap3d-api] content request failed: %v", err)
	}
	h.fail(c, http.StatusInternalServerError, response.CodeInternalError, "", nil)
}

func (h *Handler) displayLocale(c *gin.Context) (string, error) {
	return h.store.ResolveLocale(c.Request.Context(), c.Query("locale"), c.GetHeader("Accept-Language"))
}

func (h *Handler) requireAny(permissions ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		user, ok := auth.CurrentUser(c)
		allowed := false
		if ok {
			for _, permission := range permissions {
				if auth.HasPermission(user.Permissions, permission) {
					allowed = true
					break
				}
			}
		}
		if !allowed {
			h.fail(c, http.StatusForbidden, response.CodeForbidden, "", nil)
			c.Abort()
			return
		}
		c.Next()
	}
}

func pointer(value string) *string { return &value }

func (h *Handler) audit(c *gin.Context, action, targetType, targetID string, metadata map[string]any) {
	if h.auditStore == nil {
		return
	}
	user, _ := auth.CurrentUser(c)
	ip := c.ClientIP()
	agent := c.GetHeader("User-Agent")
	requestID := c.GetString(middleware.RequestIDKey)
	entry := auth.AuditEntry{ActorID: pointer(user.ID), ActorEmail: pointer(user.Email), Action: action,
		TargetType: pointer(targetType), TargetID: pointer(targetID), IP: &ip, UserAgent: &agent, RequestID: &requestID, Metadata: metadata}
	if err := h.auditStore.WriteAudit(c.Request.Context(), entry); err != nil {
		log.Printf("[snap3d-api] failed to write content audit log: %v", err)
	}
}

func fieldNames(object map[string]any) []string {
	fields := make([]string, 0, len(object))
	for key := range object {
		fields = append(fields, key)
	}
	sort.Strings(fields)
	return fields
}

func (h *Handler) ensureProjectType(c *gin.Context, id *string) (bool, error) {
	if id == nil || *id == "" {
		return true, nil
	}
	projectType, err := h.store.FindProjectTypeByID(c.Request.Context(), *id, "")
	return projectType != nil, err
}

func (h *Handler) Register(engine *gin.Engine) {
	admin := engine.Group("/v1/admin", h.adminMiddleware...)
	permission := auth.RequirePermission

	admin.GET("/project-types", permission(PermissionProjectTypesRead, h.now), h.listProjectTypes)
	admin.POST("/project-types", permission(PermissionProjectTypesWrite, h.now), h.createProjectType)
	admin.PATCH("/project-types/:id", permission(PermissionProjectTypesWrite, h.now), h.updateProjectType)

	admin.GET("/library/assets", permission(PermissionLibraryRead, h.now), h.listAssets)
	admin.POST("/library/assets", permission(PermissionLibraryWrite, h.now), h.createAsset)
	admin.POST("/library/assets/import-manifests", permission(PermissionLibraryWrite, h.now), h.importManifests)
	admin.PATCH("/library/assets/:id", h.requireAny(PermissionLibraryWrite, PermissionLibraryReview), h.updateAsset)

	admin.GET("/library/materials", permission(PermissionLibraryRead, h.now), h.listMaterials)
	admin.POST("/library/materials", permission(PermissionLibraryWrite, h.now), h.createMaterial)
	admin.PATCH("/library/materials/:id", permission(PermissionLibraryWrite, h.now), h.updateMaterial)
	admin.GET("/library/environments", permission(PermissionLibraryRead, h.now), h.listEnvironments)
	admin.POST("/library/environments", permission(PermissionLibraryWrite, h.now), h.createEnvironment)
	admin.PATCH("/library/environments/:id", permission(PermissionLibraryWrite, h.now), h.updateEnvironment)
	admin.GET("/library/lights", permission(PermissionLibraryRead, h.now), h.listLights)
	admin.POST("/library/lights", permission(PermissionLibraryWrite, h.now), h.createLight)
	admin.PATCH("/library/lights/:id", permission(PermissionLibraryWrite, h.now), h.updateLight)

	h.registerTranslations(admin, "/project-types", "project_type", PermissionProjectTypesRead, PermissionProjectTypesWrite)
	for _, route := range []struct {
		path, entity string
	}{{"/library/assets", "asset_preset"}, {"/library/materials", "material"}, {"/library/environments", "environment"}, {"/library/lights", "light"}, {"/scene-templates", "scene_template"}} {
		h.registerTranslations(admin, route.path, route.entity, PermissionLibraryRead, PermissionLibraryWrite)
	}

	admin.POST("/uploads/thumbnail", h.requireAny(PermissionProjectTypesWrite, PermissionLibraryWrite), h.uploadThumbnail)
	admin.POST("/uploads/texture", permission(PermissionLibraryWrite, h.now), h.uploadTexture)
	admin.GET("/thumbnail-jobs", permission(PermissionLibraryRead, h.now), h.listThumbnailJobs)
	admin.POST("/thumbnail-jobs", permission(PermissionLibraryWrite, h.now), h.enqueueThumbnailJobs)
	admin.PATCH("/thumbnail-jobs/:id", permission(PermissionLibraryWrite, h.now), h.updateThumbnailJob)
	admin.GET("/library/coverage", permission(PermissionLibraryRead, h.now), h.coverage)
}

func (h *Handler) listProjectTypes(c *gin.Context) {
	query, bodyErr := ParseProjectTypeQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	items, total, err := h.store.ListProjectTypes(c.Request.Context(), query, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) createProjectType(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, _, bodyErr := ParseProjectTypeBody(object, false)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	existing, err := h.store.FindProjectTypeByCode(c.Request.Context(), input.Code)
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing != nil {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "项目类型代码已存在", map[string]string{"code": "项目类型代码已存在"})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	created, err := h.store.CreateProjectType(c.Request.Context(), input, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "项目类型代码已存在", map[string]string{"code": "项目类型代码已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditProjectTypeCreate, "project_type", created.ID, map[string]any{"code": created.Code, "name": created.Name})
	h.success(c, http.StatusCreated, created)
}

func (h *Handler) updateProjectType(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return
	}
	existing, err := h.store.FindProjectTypeByID(c.Request.Context(), id, "")
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	_, patch, bodyErr := ParseProjectTypeBody(object, true)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	updated, err := h.store.UpdateProjectType(c.Request.Context(), id, patch, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	if updated == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	h.audit(c, auditProjectTypeUpdate, "project_type", id, map[string]any{"code": updated.Code, "fields": fieldNames(object)})
	h.success(c, http.StatusOK, updated)
}

func (h *Handler) listAssets(c *gin.Context) {
	query, bodyErr := ParseAssetQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	items, total, err := h.store.ListAssets(c.Request.Context(), query, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) validateFastener(c *gin.Context, raw []byte, projectTypeID *string) *fastenerValidationIssue {
	geometry, _ := ParseGeometry(decodeRawValue(raw))
	fasteners := make([]*Geometry, 0)
	if geometry.Kind == "composite" {
		for _, node := range geometry.Nodes {
			if node.Geometry != nil && node.Geometry.Kind == "procedural" && node.Geometry.Shape == "threadedFastener" {
				fasteners = append(fasteners, node.Geometry)
			}
		}
	} else if geometry.Kind == "procedural" && geometry.Shape == "threadedFastener" {
		fasteners = append(fasteners, geometry)
	}
	if len(fasteners) == 0 {
		return nil
	}
	var projectType *ProjectTypeView
	if projectTypeID != nil {
		var err error
		projectType, err = h.store.FindProjectTypeByID(c.Request.Context(), *projectTypeID, "")
		if err != nil {
			return &fastenerValidationIssue{Field: "projectTypeId", Message: err.Error()}
		}
	}
	for _, fastener := range fasteners {
		unit := inferFastenerUnit(fastener.Params["diameter"])
		if projectType != nil {
			unit = projectType.Unit
		}
		if issue := validateFastenerGeometry(fastener, unit); issue != nil {
			return issue
		}
	}
	return nil
}

func (h *Handler) createAsset(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, _, bodyErr := ParseAssetBody(object, false)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	existing, err := h.store.FindAssetByKey(c.Request.Context(), input.Key)
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing != nil {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "素材键已存在", map[string]string{"key": "素材键已存在"})
		return
	}
	if ok, err := h.ensureProjectType(c, input.ProjectTypeID); err != nil {
		h.internal(c, err)
		return
	} else if !ok {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
		return
	}
	if input.MaterialID != nil {
		material, err := h.store.FindMaterialByID(c.Request.Context(), *input.MaterialID, "")
		if err != nil {
			h.internal(c, err)
			return
		}
		if material == nil {
			h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "材质不存在", map[string]string{"materialId": "材质不存在"})
			return
		}
	}
	if issue := h.validateFastener(c, input.Geometry, input.ProjectTypeID); issue != nil {
		h.fail(c, http.StatusUnprocessableEntity, response.CodeValidationFailed, issue.Message, map[string]string{issue.Field: issue.Message})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	created, err := h.store.CreateAsset(c.Request.Context(), input, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "素材键已存在", map[string]string{"key": "素材键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditAssetCreate, "asset_preset", created.ID, map[string]any{"key": created.Key, "name": created.Name, "category": created.Category})
	h.success(c, http.StatusCreated, created)
}

func (h *Handler) updateAsset(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return
	}
	existing, err := h.store.FindAssetByID(c.Request.Context(), id, "")
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	_, patch, bodyErr := ParseAssetBody(object, true)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	user, _ := auth.CurrentUser(c)
	canWrite := auth.HasPermission(user.Permissions, PermissionLibraryWrite)
	canReview := auth.HasPermission(user.Permissions, PermissionLibraryReview)
	if (patch.ReviewStatus != nil || patch.ReviewNoteSet) && !canReview {
		h.fail(c, http.StatusForbidden, response.CodeForbidden, "缺少审核权限", map[string]string{"reviewStatus": "需要 library:review 权限"})
		return
	}
	for key := range object {
		if key != "reviewStatus" && key != "reviewNote" && !canWrite {
			h.fail(c, http.StatusForbidden, response.CodeForbidden, "缺少素材写入权限", map[string]string{key: "需要 library:write 权限"})
			return
		}
	}
	kind := existing.Kind
	if patch.Kind != nil {
		kind = *patch.Kind
	}
	if patch.GeometrySet && kind != geometryKind(patch.Geometry) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "kind 与 geometry.kind 不一致", map[string]string{"kind": "kind 与 geometry.kind 不一致"})
		return
	}
	if patch.Key != nil && *patch.Key != existing.Key {
		duplicate, err := h.store.FindAssetByKey(c.Request.Context(), *patch.Key)
		if err != nil {
			h.internal(c, err)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			h.fail(c, http.StatusConflict, response.CodeInvalidState, "素材键已存在", map[string]string{"key": "素材键已存在"})
			return
		}
	}
	if patch.ProjectTypeIDSet {
		if ok, err := h.ensureProjectType(c, patch.ProjectTypeID); err != nil {
			h.internal(c, err)
			return
		} else if !ok {
			h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
			return
		}
	}
	if patch.MaterialIDSet && patch.MaterialID != nil {
		material, err := h.store.FindMaterialByID(c.Request.Context(), *patch.MaterialID, "")
		if err != nil {
			h.internal(c, err)
			return
		}
		if material == nil {
			h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "材质不存在", map[string]string{"materialId": "材质不存在"})
			return
		}
	}
	projectTypeID := existing.ProjectTypeID
	if patch.ProjectTypeIDSet {
		projectTypeID = patch.ProjectTypeID
	}
	geometryRaw := existing.Geometry
	if patch.GeometrySet {
		geometryRaw = patch.Geometry
	}
	if issue := h.validateFastener(c, geometryRaw, projectTypeID); issue != nil {
		h.fail(c, http.StatusUnprocessableEntity, response.CodeValidationFailed, issue.Message, map[string]string{issue.Field: issue.Message})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	updated, err := h.store.UpdateAsset(c.Request.Context(), id, patch, locale, user.ID)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "素材键已存在", map[string]string{"key": "素材键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	action := auditAssetUpdate
	if patch.ReviewStatus != nil {
		action = auditAssetReview
	}
	h.audit(c, action, "asset_preset", id, map[string]any{"key": updated.Key, "fields": fieldNames(object), "reviewStatus": updated.ReviewStatus})
	h.success(c, http.StatusOK, updated)
}

func (h *Handler) importManifests(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	manifests, dryRun, bodyErr := ParseManifestImport(object)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	result, err := h.store.ImportManifests(c.Request.Context(), manifests, dryRun, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	if result.Applied {
		for _, item := range result.Results {
			targetID := item.ID
			if targetID == "" {
				targetID = item.Key
			}
			if item.Action == "create" {
				h.audit(c, auditAssetCreate, "asset_preset", targetID, map[string]any{"key": item.Key, "source": "manifest"})
			} else if item.Action == "update" {
				h.audit(c, auditAssetUpdate, "asset_preset", targetID, map[string]any{"key": item.Key, "source": "manifest"})
			}
		}
	}
	h.success(c, http.StatusOK, result)
}

func (h *Handler) listMaterials(c *gin.Context) {
	query, bodyErr := ParseMaterialQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	items, total, err := h.store.ListMaterials(c.Request.Context(), query, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) createMaterial(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, _, bodyErr := ParseMaterialBody(object, false)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	existing, err := h.store.FindMaterialByKey(c.Request.Context(), input.Key)
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing != nil {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "材质键已存在", map[string]string{"key": "材质键已存在"})
		return
	}
	if ok, err := h.ensureProjectType(c, input.ProjectTypeID); err != nil {
		h.internal(c, err)
		return
	} else if !ok {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	created, err := h.store.CreateMaterial(c.Request.Context(), input, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "材质键已存在", map[string]string{"key": "材质键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditMaterialCreate, "material", created.ID, map[string]any{"key": created.Key, "name": created.Name})
	h.success(c, http.StatusCreated, created)
}

func (h *Handler) updateMaterial(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return
	}
	existing, err := h.store.FindMaterialByID(c.Request.Context(), id, "")
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	_, patch, bodyErr := ParseMaterialBody(object, true)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	if patch.Key != nil {
		duplicate, err := h.store.FindMaterialByKey(c.Request.Context(), *patch.Key)
		if err != nil {
			h.internal(c, err)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			h.fail(c, http.StatusConflict, response.CodeInvalidState, "材质键已存在", map[string]string{"key": "材质键已存在"})
			return
		}
	}
	if patch.ProjectTypeIDSet {
		if ok, err := h.ensureProjectType(c, patch.ProjectTypeID); err != nil {
			h.internal(c, err)
			return
		} else if !ok {
			h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
			return
		}
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	updated, err := h.store.UpdateMaterial(c.Request.Context(), id, patch, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "材质键已存在", map[string]string{"key": "材质键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditMaterialUpdate, "material", id, map[string]any{"key": updated.Key, "fields": fieldNames(object)})
	h.success(c, http.StatusOK, updated)
}

func (h *Handler) listEnvironments(c *gin.Context) {
	query, bodyErr := ParseEnvironmentQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	items, total, err := h.store.ListEnvironments(c.Request.Context(), query, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) createEnvironment(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, _, bodyErr := ParseEnvironmentBody(object, false)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	existing, err := h.store.FindEnvironmentByKey(c.Request.Context(), input.Key)
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing != nil {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "环境键已存在", map[string]string{"key": "环境键已存在"})
		return
	}
	if ok, err := h.ensureProjectType(c, input.ProjectTypeID); err != nil {
		h.internal(c, err)
		return
	} else if !ok {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	created, err := h.store.CreateEnvironment(c.Request.Context(), input, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "环境键已存在", map[string]string{"key": "环境键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditEnvironmentCreate, "environment", created.ID, map[string]any{"key": created.Key, "name": created.Name})
	h.success(c, http.StatusCreated, created)
}

func (h *Handler) updateEnvironment(c *gin.Context) {
	h.updateEnvironmentOrLight(c, true)
}

func (h *Handler) updateLight(c *gin.Context) {
	h.updateEnvironmentOrLight(c, false)
}

func (h *Handler) updateEnvironmentOrLight(c *gin.Context, environment bool) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return
	}
	if environment {
		existing, err := h.store.FindEnvironmentByID(c.Request.Context(), id, "")
		if err != nil {
			h.internal(c, err)
			return
		}
		if existing == nil {
			h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
			return
		}
	} else {
		existing, err := h.store.FindLightByID(c.Request.Context(), id, "")
		if err != nil {
			h.internal(c, err)
			return
		}
		if existing == nil {
			h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
			return
		}
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	if environment {
		_, patch, bodyErr := ParseEnvironmentBody(object, true)
		if bodyErr != nil {
			h.bodyError(c, bodyErr)
			return
		}
		if patch.Key != nil {
			duplicate, err := h.store.FindEnvironmentByKey(c.Request.Context(), *patch.Key)
			if err != nil {
				h.internal(c, err)
				return
			}
			if duplicate != nil && duplicate.ID != id {
				h.fail(c, http.StatusConflict, response.CodeInvalidState, "环境键已存在", map[string]string{"key": "环境键已存在"})
				return
			}
		}
		if patch.ProjectTypeIDSet {
			if ok, err := h.ensureProjectType(c, patch.ProjectTypeID); err != nil {
				h.internal(c, err)
				return
			} else if !ok {
				h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
				return
			}
		}
		updated, err := h.store.UpdateEnvironment(c.Request.Context(), id, patch, locale)
		if IsUniqueViolation(err) {
			h.fail(c, http.StatusConflict, response.CodeInvalidState, "环境键已存在", map[string]string{"key": "环境键已存在"})
			return
		}
		if err != nil {
			h.internal(c, err)
			return
		}
		h.audit(c, auditEnvironmentUpdate, "environment", id, map[string]any{"key": updated.Key, "fields": fieldNames(object)})
		h.success(c, http.StatusOK, updated)
		return
	}
	_, patch, bodyErr := ParseLightBody(object, true)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	if patch.Key != nil {
		duplicate, err := h.store.FindLightByKey(c.Request.Context(), *patch.Key)
		if err != nil {
			h.internal(c, err)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			h.fail(c, http.StatusConflict, response.CodeInvalidState, "灯光键已存在", map[string]string{"key": "灯光键已存在"})
			return
		}
	}
	if patch.ProjectTypeIDSet {
		if ok, err := h.ensureProjectType(c, patch.ProjectTypeID); err != nil {
			h.internal(c, err)
			return
		} else if !ok {
			h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
			return
		}
	}
	updated, err := h.store.UpdateLight(c.Request.Context(), id, patch, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "灯光键已存在", map[string]string{"key": "灯光键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditLightUpdate, "light", id, map[string]any{"key": updated.Key, "fields": fieldNames(object)})
	h.success(c, http.StatusOK, updated)
}

func (h *Handler) listLights(c *gin.Context) {
	query, bodyErr := ParseLightQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	items, total, err := h.store.ListLights(c.Request.Context(), query, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) createLight(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, _, bodyErr := ParseLightBody(object, false)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	existing, err := h.store.FindLightByKey(c.Request.Context(), input.Key)
	if err != nil {
		h.internal(c, err)
		return
	}
	if existing != nil {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "灯光键已存在", map[string]string{"key": "灯光键已存在"})
		return
	}
	if ok, err := h.ensureProjectType(c, input.ProjectTypeID); err != nil {
		h.internal(c, err)
		return
	} else if !ok {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在", map[string]string{"projectTypeId": "项目类型不存在"})
		return
	}
	locale, err := h.displayLocale(c)
	if err != nil {
		h.internal(c, err)
		return
	}
	created, err := h.store.CreateLight(c.Request.Context(), input, locale)
	if IsUniqueViolation(err) {
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "灯光键已存在", map[string]string{"key": "灯光键已存在"})
		return
	}
	if err != nil {
		h.internal(c, err)
		return
	}
	h.audit(c, auditLightCreate, "light", created.ID, map[string]any{"key": created.Key, "name": created.Name})
	h.success(c, http.StatusCreated, created)
}

func (h *Handler) registerTranslations(group *gin.RouterGroup, basePath, entity, readPermission, writePermission string) {
	group.GET(basePath+"/:id/translations", auth.RequirePermission(readPermission, h.now), func(c *gin.Context) {
		h.translationList(c, entity)
	})
	group.PUT(basePath+"/:id/translations/:locale", auth.RequirePermission(writePermission, h.now), func(c *gin.Context) {
		h.translationPut(c, entity)
	})
	group.DELETE(basePath+"/:id/translations/:locale", auth.RequirePermission(writePermission, h.now), func(c *gin.Context) {
		h.translationDelete(c, entity)
	})
	group.PUT(basePath+"/:id/translations", auth.RequirePermission(writePermission, h.now), func(c *gin.Context) {
		h.translationBatch(c, entity)
	})
}

func (h *Handler) translationID(c *gin.Context) (string, bool) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return "", false
	}
	return id, true
}

func (h *Handler) translationList(c *gin.Context, entity string) {
	id, ok := h.translationID(c)
	if !ok {
		return
	}
	matrix, err := h.store.ListTranslations(c.Request.Context(), entity, id)
	if err != nil {
		h.internal(c, err)
		return
	}
	if matrix == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	h.success(c, http.StatusOK, matrix)
}

func (h *Handler) translationFailure(c *gin.Context, status string) bool {
	switch status {
	case "not_found":
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
	case "language_not_found":
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "语言不存在", map[string]string{"locale": "语言不存在"})
	case "default_locked":
		h.fail(c, http.StatusConflict, response.CodeInvalidState, "默认语言翻译不可删除", map[string]string{"locale": "默认语言翻译不可删除"})
	case "translation_not_found":
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "翻译不存在", nil)
	default:
		return false
	}
	return true
}

func (h *Handler) translationPut(c *gin.Context, entity string) {
	id, ok := h.translationID(c)
	if !ok {
		return
	}
	locale := strings.TrimSpace(c.Param("locale"))
	if locale == "" {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "语言代码不能为空", map[string]string{"locale": "语言代码不能为空"})
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, bodyErr := ParseTranslationBody(object)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	status, err := h.store.UpsertTranslation(c.Request.Context(), entity, id, locale, input)
	if err != nil {
		h.internal(c, err)
		return
	}
	if h.translationFailure(c, status) {
		return
	}
	h.audit(c, auditTranslationUpdate, entity, id, map[string]any{"locale": locale})
	h.translationList(c, entity)
}

func (h *Handler) translationDelete(c *gin.Context, entity string) {
	id, ok := h.translationID(c)
	if !ok {
		return
	}
	locale := strings.TrimSpace(c.Param("locale"))
	if locale == "" {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "语言代码不能为空", map[string]string{"locale": "语言代码不能为空"})
		return
	}
	status, err := h.store.DeleteTranslation(c.Request.Context(), entity, id, locale)
	if err != nil {
		h.internal(c, err)
		return
	}
	if h.translationFailure(c, status) {
		return
	}
	h.audit(c, auditTranslationDelete, entity, id, map[string]any{"locale": locale})
	h.translationList(c, entity)
}

func (h *Handler) translationBatch(c *gin.Context, entity string) {
	id, ok := h.translationID(c)
	if !ok {
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	items, bodyErr := ParseBatchTranslations(object)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	locales := make([]string, 0, len(items))
	for _, item := range items {
		status, err := h.store.UpsertTranslation(c.Request.Context(), entity, id, item.Locale, TranslationInput{Name: item.Name, Description: item.Description})
		if err != nil {
			h.internal(c, err)
			return
		}
		if h.translationFailure(c, status) {
			return
		}
		locales = append(locales, item.Locale)
	}
	h.audit(c, auditTranslationUpdate, entity, id, map[string]any{"locales": locales})
	h.translationList(c, entity)
}

func (h *Handler) uploadThumbnail(c *gin.Context) {
	h.uploadImage(c, "thumbnails", thumbnailMaxBytes, "缩略图不能超过 32 KB", "缩略图上传失败")
}

func (h *Handler) uploadTexture(c *gin.Context) {
	h.uploadImage(c, "textures", textureMaxBytes, "纹理图片不能超过 4 MB", "纹理上传失败")
}

func (h *Handler) uploadImage(c *gin.Context, category string, maxBytes int, sizeMessage, failureMessage string) {
	form, err := c.MultipartForm()
	if err != nil {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "请求必须是 multipart/form-data", nil)
		return
	}
	files := form.File["file"]
	if len(files) == 0 {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "缺少 file 字段", map[string]string{"file": "缺少 file 字段"})
		return
	}
	file := files[0]
	contentType := file.Header.Get("Content-Type")
	if _, ok := imageMIMEExtensions[contentType]; !ok {
		h.fail(c, http.StatusUnsupportedMediaType, response.CodeUnsupportedFormat, "仅支持 PNG / JPEG / WebP / SVG", map[string]string{"file": "仅支持 PNG / JPEG / WebP / SVG"})
		return
	}
	if file.Size > int64(maxBytes) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, sizeMessage, map[string]string{"file": sizeMessage})
		return
	}
	opened, err := file.Open()
	if err != nil {
		h.fail(c, http.StatusInternalServerError, response.CodeInternalError, failureMessage, nil)
		return
	}
	defer opened.Close()
	data, err := io.ReadAll(io.LimitReader(opened, int64(maxBytes)+1))
	if err != nil || len(data) > maxBytes {
		h.fail(c, http.StatusInternalServerError, response.CodeInternalError, failureMessage, nil)
		return
	}
	if h.storage == nil {
		h.fail(c, http.StatusInternalServerError, response.CodeInternalError, failureMessage, nil)
		return
	}
	path, err := h.storage.UploadPublicImage(category, data, contentType, maxBytes)
	if err != nil {
		log.Printf("[snap3d-api] upload %s failed: %v", category, err)
		h.fail(c, http.StatusInternalServerError, response.CodeInternalError, failureMessage, nil)
		return
	}
	if replace := c.PostForm("replace"); replace != "" {
		if err := h.storage.RemovePublicImage(replace, category); err != nil {
			log.Printf("[snap3d-api] delete replaced image failed: %v", err)
		}
	}
	h.success(c, http.StatusCreated, gin.H{"path": path})
}

func (h *Handler) listThumbnailJobs(c *gin.Context) {
	query, bodyErr := ParseThumbnailJobQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	items, total, err := h.store.ListThumbnailJobs(c.Request.Context(), query)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"items": items, "pagination": buildPagination(query.Page, query.Limit, total)})
}

func (h *Handler) enqueueThumbnailJobs(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	input, bodyErr := ParseCreateThumbnailJobs(object)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	user, _ := auth.CurrentUser(c)
	items, err := h.store.EnqueueThumbnailJobs(c.Request.Context(), input, user.ID)
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, gin.H{"jobs": items})
}

func (h *Handler) updateThumbnailJob(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		h.fail(c, http.StatusBadRequest, response.CodeValidationFailed, "id 必须是 UUID", nil)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	patch, bodyErr := ParseThumbnailJobPatch(object)
	if bodyErr != nil {
		h.bodyError(c, bodyErr)
		return
	}
	job, err := h.store.UpdateThumbnailJob(c.Request.Context(), id, patch)
	if err != nil {
		h.internal(c, err)
		return
	}
	if job == nil {
		h.fail(c, http.StatusNotFound, response.CodeNotFound, "", nil)
		return
	}
	h.success(c, http.StatusOK, job)
}

func (h *Handler) coverage(c *gin.Context) {
	coverage, err := h.store.ThumbnailCoverage(c.Request.Context())
	if err != nil {
		h.internal(c, err)
		return
	}
	h.success(c, http.StatusOK, coverage)
}
