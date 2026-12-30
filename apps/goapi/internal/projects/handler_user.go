package projects

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

func (h *Handler) user(c *gin.Context) auth.User {
	user, _ := auth.CurrentUser(c)
	return user
}

// canToggleMultiplayer 判断当前用户能否开启分享的多人漫游：Ultra 会员专属，
// 管理员（*_admin）保留以便排查；普通/免费档（user、lite、pro）不可用。
func canToggleMultiplayer(user auth.User) bool {
	return user.RoleCode == "ultra" || strings.HasSuffix(user.RoleCode, "_admin")
}

func (h *Handler) quota(user auth.User) int {
	if user.MaxProjects != nil {
		return *user.MaxProjects
	}
	return h.maxProjects
}

func validID(c *gin.Context) string {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		return ""
	}
	return id
}

func (h *Handler) listProjects(c *gin.Context) {
	query, bodyErr := parseProjectListQuery(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	user := h.user(c)
	items, total, err := h.store.List(c.Request.Context(), user.ID, query)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	used, err := h.store.Count(c.Request.Context(), user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(query.Page, query.Limit, total), "quota": gin.H{"maxProjects": h.quota(user), "usedProjects": used}})
}

func (h *Handler) createProject(c *gin.Context) {
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	input, bodyErr := parseCreateProject(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if result := checkSceneCapabilities(c, input.Scene); result != nil {
		h.failCheck(c, *result)
		return
	}
	user := h.user(c)
	used, err := h.store.Count(c.Request.Context(), user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if used >= h.quota(user) {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeQuotaExceeded, "项目数量已达上限", nil, nil)
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), input.ProjectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil || !projectType.IsActive {
		fail(c, h.now, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在或已停用", map[string]string{"projectTypeId": "项目类型不存在或已停用"}, nil)
		return
	}
	if len(input.Scene) > 0 {
		if gate := sceneVersionGate(input.Scene, h.writeVersion); gate != nil {
			h.failVersionGate(c, *gate, false)
			return
		}
		normalized, checked := validateProjectScene(input.Scene, projectType, h.writeVersion)
		if checked != nil {
			h.failCheck(c, *checked)
			return
		}
		input.Scene = normalized
	} else if h.writeVersion >= 3 {
		var template json.RawMessage
		if projectType.Code == "education" {
			defaultTemplate, err := h.content.FindDefaultSceneTemplate(c.Request.Context(), projectType.ID)
			if err != nil {
				internal(c, h.now, err)
				return
			}
			if defaultTemplate != nil {
				template = defaultTemplate.Scene
			}
		}
		initial := initialProjectScene(projectType, template)
		normalized, checked := validateProjectScene(initial, projectType, h.writeVersion)
		if checked != nil {
			h.failCheck(c, *checked)
			return
		}
		input.Scene = normalized
	}
	created, err := h.store.Create(c.Request.Context(), user.ID, input)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusCreated, created)
}

func copyName(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		name = "Untitled"
	}
	runes := []rune(name)
	if len(runes) > 115 {
		runes = runes[:115]
	}
	return string(runes) + " copy"
}

func (h *Handler) copyProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	user := h.user(c)
	project, err := h.store.FindMeta(c.Request.Context(), id, user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if project == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	used, err := h.store.Count(c.Request.Context(), user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if used >= h.quota(user) {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeQuotaExceeded, "项目数量已达上限", nil, nil)
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), project.ProjectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil || !projectType.IsActive {
		fail(c, h.now, http.StatusBadRequest, response.CodeValidationFailed, "项目类型不存在或已停用", map[string]string{"projectTypeId": "项目类型不存在或已停用"}, nil)
		return
	}
	created, err := h.store.Copy(c.Request.Context(), id, user.ID, copyName(project.Name))
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if created == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusCreated, created)
}

func (h *Handler) getProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.store.Find(c.Request.Context(), id, h.user(c).ID)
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

func (h *Handler) getProjectMeta(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.store.FindMeta(c.Request.Context(), id, h.user(c).ID)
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

func (h *Handler) saveProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	user := h.user(c)
	existing, err := h.store.FindMeta(c.Request.Context(), id, user.ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if existing == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	expected, ok := readIfMatch(c)
	if !ok || expected != existing.Revision {
		fail(c, h.now, http.StatusConflict, response.CodeRevisionMismatch, "项目已被更新，请刷新后重试", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	input, bodyErr := parseUpdateProject(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	if result := checkSceneCapabilities(c, input.Scene); result != nil {
		h.failCheck(c, *result)
		return
	}
	if len(input.Scene) > 0 {
		if h.writeVersion < 3 && existing.SchemaVersion >= 3 {
			fail(c, h.now, http.StatusConflict, response.CodeInvalidState, "项目已包含 v3 场景，关闭 sceneV3 时不能覆盖保存；请开启开关或按回滚预案处理", nil, nil)
			return
		}
		projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), existing.ProjectTypeID, "")
		if err != nil {
			internal(c, h.now, err)
			return
		}
		if projectType == nil {
			fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
			return
		}
		if gate := sceneVersionGate(input.Scene, h.writeVersion); gate != nil {
			h.failVersionGate(c, *gate, false)
			return
		}
		normalized, checked := validateProjectScene(input.Scene, projectType, h.writeVersion)
		if checked != nil {
			h.failCheck(c, *checked)
			return
		}
		input.Scene = normalized
	}
	var saved *ProjectSaveResult
	if len(input.Scene) > 0 {
		result, saveErr := h.store.SaveScene(c.Request.Context(), id, user.ID, input, expected)
		if saveErr != nil {
			internal(c, h.now, saveErr)
			return
		}
		switch result.Reason {
		case "scene_shrink":
			message := fmt.Sprintf("场景规模从 %d 个节点降到 %d 个节点，已阻止自动覆盖；确认要大幅删除请允许后重新保存", result.ExistingNodes, result.IncomingNodes)
			fail(c, h.now, http.StatusConflict, response.CodeSceneShrinkBlocked, message, map[string]string{"scene": "场景规模大幅缩小，已阻止覆盖", "existingNodes": fmt.Sprint(result.ExistingNodes), "incomingNodes": fmt.Sprint(result.IncomingNodes)}, nil)
			return
		case "revision_mismatch":
			fail(c, h.now, http.StatusConflict, response.CodeRevisionMismatch, "项目已被更新，请刷新后重试", nil, nil)
			return
		case "not_found":
			fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
			return
		}
		if result.BackupVersion != nil {
			c.Header("x-snap3d-backup-version", fmt.Sprint(*result.BackupVersion))
		}
		saved = result.Project
		if saved == nil {
			fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
			return
		}
		metadata := gin.H{"revision": saved.Revision, "existingNodes": result.ExistingNodes, "incomingNodes": nodeCount(input.Scene), "allowedShrink": input.AllowSceneShrink, "backupVersion": result.BackupVersion}
		writeAudit(c, h.auditStore, "project.save", "project", id, metadata)
		success(c, h.now, http.StatusOK, saved)
		return
	}
	updated, err := h.store.Update(c.Request.Context(), id, user.ID, input)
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

func (h *Handler) deleteProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	deleted, err := h.store.SoftDelete(c.Request.Context(), id, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if !deleted {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, nil)
}

func (h *Handler) unpublishProject(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	project, err := h.store.Unpublish(c.Request.Context(), id, h.user(c).ID)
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

func (h *Handler) listShares(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	shares, owned, err := h.store.ListShares(c.Request.Context(), id, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if !owned {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": shares})
}

func (h *Handler) createShare(c *gin.Context) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	expires, bodyErr := parseShare(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	share, reason, err := h.store.CreateShare(c.Request.Context(), id, h.user(c).ID, expires)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if reason == "quota" {
		fail(c, h.now, http.StatusUnprocessableEntity, response.CodeQuotaExceeded, "每个项目最多 5 个有效分享链接", nil, nil)
		return
	}
	if reason != "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusCreated, share)
}

func (h *Handler) updateShare(c *gin.Context) {
	id, shareID := validID(c), c.Param("shareId")
	if id == "" || !uuidPattern.MatchString(shareID) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	object, bodyErr := readObject(c)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	patch, bodyErr := parseSharePatch(object)
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	// 非 ultra 用户的开关一律强制关闭：与前端隐藏勾选形成双保险，防止直接调 API 绕过。
	if patch.AllowMultiplayer != nil && !canToggleMultiplayer(h.user(c)) {
		allowed := false
		patch.AllowMultiplayer = &allowed
	}
	share, err := h.store.UpdateShare(c.Request.Context(), id, shareID, h.user(c).ID, patch)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if share == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, share)
}

func (h *Handler) revokeShare(c *gin.Context) {
	id, shareID := validID(c), c.Param("shareId")
	if id == "" || !uuidPattern.MatchString(shareID) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	revoked, err := h.store.RevokeShare(c.Request.Context(), id, shareID, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if !revoked {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, nil)
}

func (h *Handler) failBody(c *gin.Context, err *BodyError) {
	fail(c, h.now, http.StatusBadRequest, response.CodeValidationFailed, err.Message, err.Fields, nil)
}

func (h *Handler) failCheck(c *gin.Context, result sceneCheck) {
	fail(c, h.now, result.Status, result.Code, result.Message, result.Fields, result.Budget)
}

func (h *Handler) failVersionGate(c *gin.Context, gate versionGate, publish bool) {
	message := fmt.Sprintf("场景版本 v%d 高于当前支持的 v%d，请刷新或升级客户端后重试", gate.Current, gate.Supported)
	fields := map[string]string{"scene": fmt.Sprintf("当前最多支持 v%d", gate.Supported)}
	if publish {
		message = fmt.Sprintf("场景版本 v%d 高于当前发布支持的 v%d，请刷新或升级后重试", gate.Current, gate.Supported)
		fields["scene"] = "发布快照版本过新"
	}
	fail(c, h.now, http.StatusConflict, response.CodeInvalidState, message, fields, nil)
}

func (h *Handler) resolveVersionProject(c *gin.Context) (string, *ProjectMeta, bool) {
	id := validID(c)
	if id == "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return "", nil, false
	}
	project, err := h.store.FindMeta(c.Request.Context(), id, h.user(c).ID)
	if err != nil {
		internal(c, h.now, err)
		return "", nil, false
	}
	if project != nil {
		return id, project, true
	}
	exists, err := h.store.Exists(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return "", nil, false
	}
	if exists {
		fail(c, h.now, http.StatusForbidden, response.CodeForbidden, "无权访问该项目版本", nil, nil)
	} else {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
	}
	return "", nil, false
}

func (h *Handler) listVersions(c *gin.Context) {
	id, _, ok := h.resolveVersionProject(c)
	if !ok {
		return
	}
	page, limit, bodyErr := parsePage(c.Request.URL.Query())
	if bodyErr != nil {
		h.failBody(c, bodyErr)
		return
	}
	items, total, err := h.store.ListVersions(c.Request.Context(), id, page, limit)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"items": items, "pagination": pagination(page, limit, total)})
}

func (h *Handler) getVersion(c *gin.Context) {
	id, _, ok := h.resolveVersionProject(c)
	if !ok {
		return
	}
	versionID := c.Param("versionId")
	if !uuidPattern.MatchString(versionID) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	version, err := h.store.FindVersion(c.Request.Context(), id, versionID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if version == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "版本不存在", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, version)
}

func (h *Handler) restoreVersion(c *gin.Context) {
	id, project, ok := h.resolveVersionProject(c)
	if !ok {
		return
	}
	expected, valid := readIfMatch(c)
	if !valid || expected != project.Revision {
		fail(c, h.now, http.StatusConflict, response.CodeRevisionMismatch, "项目已被更新，请刷新后重试", nil, nil)
		return
	}
	versionID := c.Param("versionId")
	if !uuidPattern.MatchString(versionID) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	version, err := h.store.FindVersion(c.Request.Context(), id, versionID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if version == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "版本不存在", nil, nil)
		return
	}
	if result := checkSceneCapabilities(c, version.Scene); result != nil {
		h.failCheck(c, *result)
		return
	}
	projectType, err := h.content.FindProjectTypeByID(c.Request.Context(), project.ProjectTypeID, "")
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if projectType == nil {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	if gate := sceneVersionGate(version.Scene, h.writeVersion); gate != nil {
		h.failVersionGate(c, *gate, false)
		return
	}
	catalog, err := h.models.ProjectModelCatalog(c.Request.Context(), id)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	locale := response.ResolveLocale(c.GetHeader("Accept-Language"))
	checked := guardProjectScene(version.Scene, projectType, locale, "restore", h.writeVersion, catalog)
	if checked != nil {
		h.failCheck(c, *checked)
		return
	}
	authorName := h.user(c).DisplayName
	restored, err := h.store.RestoreVersion(c.Request.Context(), id, h.user(c).ID, versionID, RestoreInput{ExpectedRevision: expected, Scene: version.Scene, SchemaVersion: readSceneVersion(version.Scene), AuthorName: &authorName})
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if restored.Reason == "revision_mismatch" {
		fail(c, h.now, http.StatusConflict, response.CodeRevisionMismatch, "项目已被更新，请刷新后重试", nil, nil)
		return
	}
	if restored.Reason != "" {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"project": restored.Project, "version": restored.Version})
}

func (h *Handler) deleteVersion(c *gin.Context) {
	id, _, ok := h.resolveVersionProject(c)
	if !ok {
		return
	}
	versionID := c.Param("versionId")
	if !uuidPattern.MatchString(versionID) {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "", nil, nil)
		return
	}
	removed, err := h.store.DeleteVersion(c.Request.Context(), id, h.user(c).ID, versionID)
	if err != nil {
		internal(c, h.now, err)
		return
	}
	if !removed {
		fail(c, h.now, http.StatusNotFound, response.CodeNotFound, "版本不存在", nil, nil)
		return
	}
	success(c, h.now, http.StatusOK, gin.H{"id": versionID})
}
