package auth

import (
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

func (h *Handler) listUsers(c *gin.Context) {
	query, message := parseUserListQuery(c.Request.URL.Query())
	if message != "" {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, message, nil)
		return
	}
	items, total, err := h.store.ListUsers(c.Request.Context(), ListUsersParams{
		Page:   query.Page,
		Limit:  query.Limit,
		Q:      query.Q,
		Role:   query.Role,
		Status: query.Status,
	})
	if err != nil {
		log.Printf("[snap3d-api] list users failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	successJSON(c, h.now, http.StatusOK, gin.H{
		"items":      items,
		"pagination": buildPagination(query.Page, query.Limit, total),
	})
}

func (h *Handler) createUser(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseCreateUser(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}

	role, err := h.store.FindRoleByCode(c.Request.Context(), input.RoleCode)
	if err != nil {
		log.Printf("[snap3d-api] create user failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if role == nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "角色不存在", map[string]string{"roleCode": "角色不存在"})
		return
	}
	if existing, err := h.store.FindUserByEmail(c.Request.Context(), input.Email); err != nil {
		internalErrorJSON(c, h.now)
		return
	} else if existing != nil {
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "邮箱已存在", map[string]string{"email": "邮箱已存在"})
		return
	}
	if existing, err := h.store.FindUserByUsername(c.Request.Context(), input.Username); err != nil {
		internalErrorJSON(c, h.now)
		return
	} else if existing != nil {
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "用户名已存在", map[string]string{"username": "用户名已存在"})
		return
	}

	passwordHash, err := HashPassword(input.Password)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	created, err := h.store.CreateUser(c.Request.Context(), CreateUserInput{
		Email:           input.Email,
		Username:        input.Username,
		DisplayName:     input.DisplayName,
		PasswordHash:    passwordHash,
		RoleCode:        input.RoleCode,
		PreferredLocale: input.PreferredLocale,
		IsActive:        input.IsActive,
	})
	if err != nil {
		if IsUniqueViolation(err) {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "邮箱或用户名已被使用", nil)
			return
		}
		log.Printf("[snap3d-api] create user failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}

	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditUserCreate,
		TargetType: pointer("user"),
		TargetID:   pointer(created.ID),
		Metadata:   map[string]any{"email": created.Email, "roleCode": created.RoleCode},
	})
	successJSON(c, h.now, http.StatusCreated, created)
}

func (h *Handler) updateUser(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "id 必须是 UUID", nil)
		return
	}
	existing, err := h.store.FindUserByID(c.Request.Context(), id)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	if existing == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseUpdateUser(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}

	actor, _ := CurrentUser(c)
	if id == actor.ID && input.IsActive != nil && !*input.IsActive {
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "不能停用当前登录的账号", nil)
		return
	}
	if input.Username != nil {
		duplicate, err := h.store.FindUserByUsername(c.Request.Context(), *input.Username)
		if err != nil {
			internalErrorJSON(c, h.now)
			return
		}
		if duplicate != nil && duplicate.ID != id {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "用户名已存在", map[string]string{"username": "用户名已存在"})
			return
		}
	}
	if input.RoleCode != nil {
		role, err := h.store.FindRoleByCode(c.Request.Context(), *input.RoleCode)
		if err != nil {
			internalErrorJSON(c, h.now)
			return
		}
		if role == nil {
			failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "角色不存在", map[string]string{"roleCode": "角色不存在"})
			return
		}
	}

	nextRole := existing.RoleCode
	if input.RoleCode != nil {
		nextRole = *input.RoleCode
	}
	nextActive := existing.IsActive
	if input.IsActive != nil {
		nextActive = *input.IsActive
	}
	if existing.RoleCode == "super_admin" && (nextRole != "super_admin" || !nextActive) {
		remaining, err := h.store.CountActiveSuperAdmins(c.Request.Context(), id)
		if err != nil {
			internalErrorJSON(c, h.now)
			return
		}
		if remaining == 0 {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "至少保留一个启用的超级管理员", nil)
			return
		}
	}

	updated, err := h.store.UpdateUser(c.Request.Context(), id, UserPatch{
		Username:        input.Username,
		DisplayName:     input.DisplayName,
		RoleCode:        input.RoleCode,
		PreferredLocale: input.PreferredLocale,
		IsActive:        input.IsActive,
	})
	if err != nil {
		if IsUniqueViolation(err) {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "用户名已存在", nil)
			return
		}
		log.Printf("[snap3d-api] update user failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if updated == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	fields := make([]string, 0, 5)
	for _, key := range []string{"username", "displayName", "roleCode", "preferredLocale", "isActive"} {
		if _, ok := object[key]; ok {
			fields = append(fields, key)
		}
	}
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditUserUpdate,
		TargetType: pointer("user"),
		TargetID:   pointer(id),
		Metadata:   map[string]any{"fields": fields, "roleCode": updated.RoleCode},
	})
	successJSON(c, h.now, http.StatusOK, updated)
}

func (h *Handler) resetUserPassword(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "id 必须是 UUID", nil)
		return
	}
	existing, err := h.store.FindUserByID(c.Request.Context(), id)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	if existing == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	if err := rejectUnknownKeys(object, "password"); err != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, err.Message, err.Fields)
		return
	}
	password, ok := stringValue(object, "password")
	if !ok {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "password: 密码至少 8 个字符", map[string]string{"password": "密码至少 8 个字符"})
		return
	}
	if message := ValidatePassword(password); message != "" {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, "password: "+message, map[string]string{"password": message})
		return
	}

	hash, err := HashPassword(password)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	if err := h.store.UpdatePassword(c.Request.Context(), id, hash); err != nil {
		log.Printf("[snap3d-api] reset user password failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}

	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditUserPassword,
		TargetType: pointer("user"),
		TargetID:   pointer(id),
		Metadata:   map[string]any{"email": existing.Email},
	})
	successJSON(c, h.now, http.StatusOK, nil)
}

func (h *Handler) listRoles(c *gin.Context) {
	items, err := h.store.ListRoles(c.Request.Context())
	if err != nil {
		log.Printf("[snap3d-api] list roles failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	successJSON(c, h.now, http.StatusOK, gin.H{"items": items})
}

func (h *Handler) updateRole(c *gin.Context) {
	code := c.Param("code")
	existing, err := h.store.FindRoleByCode(c.Request.Context(), code)
	if err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	if existing == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseUpdateRole(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}

	if code == "super_admin" && input.PermissionsSet {
		granted := make(map[string]struct{}, len(input.Permissions))
		for _, permission := range input.Permissions {
			granted[permission] = struct{}{}
		}
		for _, permission := range AdminPermissions {
			if _, ok := granted[permission]; !ok {
				failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "超级管理员必须保留全部权限", nil)
				return
			}
		}
	}

	updated, err := h.store.UpdateRole(c.Request.Context(), code, RolePatch{
		Name:           input.Name,
		Description:    input.Description,
		DescriptionSet: input.DescriptionSet,
		Permissions:    input.Permissions,
		PermissionsSet: input.PermissionsSet,
		MaxProjects:    input.MaxProjects,
		MaxProjectsSet: input.MaxProjectsSet,
	})
	if err != nil {
		log.Printf("[snap3d-api] update role failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if updated == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	fields := make([]string, 0, 4)
	for _, key := range []string{"name", "description", "permissions", "maxProjects"} {
		if _, ok := object[key]; ok {
			fields = append(fields, key)
		}
	}
	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditRoleUpdate,
		TargetType: pointer("role"),
		TargetID:   pointer(code),
		Metadata:   map[string]any{"fields": fields, "permissionCount": len(updated.Permissions)},
	})
	successJSON(c, h.now, http.StatusOK, updated)
}

func (h *Handler) listAuditLogs(c *gin.Context) {
	query, message := parseAuditQuery(c.Request.URL.Query())
	if message != "" {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, message, nil)
		return
	}
	items, total, err := h.store.ListAuditLogs(c.Request.Context(), ListAuditParams{
		Page:    query.Page,
		Limit:   query.Limit,
		Action:  query.Action,
		ActorID: query.ActorID,
	})
	if err != nil {
		log.Printf("[snap3d-api] list audit logs failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	successJSON(c, h.now, http.StatusOK, gin.H{
		"items":      items,
		"pagination": buildPagination(query.Page, query.Limit, total),
	})
}
