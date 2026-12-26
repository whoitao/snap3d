package auth

import (
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

func (h *Handler) listLanguages(c *gin.Context) {
	items, err := h.store.ListLanguages(c.Request.Context())
	if err != nil {
		log.Printf("[snap3d-api] list languages failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	successJSON(c, h.now, http.StatusOK, gin.H{"items": items})
}

func (h *Handler) createLanguage(c *gin.Context) {
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseCreateLanguage(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	created, err := h.store.CreateLanguage(c.Request.Context(), input)
	if err != nil {
		if IsUniqueViolation(err) {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "语言代码已存在", map[string]string{"code": "语言代码已存在"})
			return
		}
		log.Printf("[snap3d-api] create language failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}

	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditLanguageCreate,
		TargetType: pointer("language"),
		TargetID:   pointer(created.Code),
		Metadata:   map[string]any{"nativeName": created.NativeName},
	})
	successJSON(c, h.now, http.StatusCreated, created)
}

func (h *Handler) updateLanguage(c *gin.Context) {
	code := c.Param("code")
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	patch, bodyErr := parseUpdateLanguage(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}

	items, err := h.store.ListLanguages(c.Request.Context())
	if err != nil {
		log.Printf("[snap3d-api] update language failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	var target *Language
	for index := range items {
		if items[index].Code == code {
			target = &items[index]
			break
		}
	}
	if target == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}
	// 默认语言必须保持启用，否则站点会失去默认语言。
	if patch.IsEnabled != nil && !*patch.IsEnabled && target.IsDefault {
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "默认语言不可停用", nil)
		return
	}

	updated, err := h.store.UpdateLanguage(c.Request.Context(), code, patch)
	if err != nil {
		log.Printf("[snap3d-api] update language failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if updated == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}

	fields := make([]string, 0, 4)
	for _, key := range []string{"nativeName", "direction", "isEnabled", "sortOrder"} {
		if _, ok := object[key]; ok {
			fields = append(fields, key)
		}
	}
	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditLanguageUpdate,
		TargetType: pointer("language"),
		TargetID:   pointer(code),
		Metadata:   map[string]any{"fields": fields},
	})
	successJSON(c, h.now, http.StatusOK, updated)
}

func (h *Handler) setDefaultLanguage(c *gin.Context) {
	code := c.Param("code")
	updated, err := h.store.SetDefaultLanguage(c.Request.Context(), code)
	if err != nil {
		log.Printf("[snap3d-api] set default language failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if updated == nil {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}
	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditLanguageDefault,
		TargetType: pointer("language"),
		TargetID:   pointer(code),
	})
	successJSON(c, h.now, http.StatusOK, updated)
}

func (h *Handler) deleteLanguage(c *gin.Context) {
	code := c.Param("code")
	status, err := h.store.DeleteLanguage(c.Request.Context(), code)
	if err != nil {
		// 翻译表 locale 外键为 RESTRICT：被翻译引用的语言不能删除。
		if IsForeignKeyViolation(err) {
			failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "语言已被内容翻译引用，无法删除", map[string]string{"code": "语言已被内容翻译引用，无法删除"})
			return
		}
		log.Printf("[snap3d-api] delete language failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	switch status {
	case "not_found":
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	case "default":
		failJSON(c, h.now, response.CodeInvalidState, http.StatusConflict, "默认语言不可删除", nil)
		return
	}
	actor, _ := CurrentUser(c)
	h.audit(c, AuditEntry{
		ActorID:    pointer(actor.ID),
		ActorEmail: pointer(actor.Email),
		Action:     auditLanguageDelete,
		TargetType: pointer("language"),
		TargetID:   pointer(code),
	})
	successJSON(c, h.now, http.StatusOK, nil)
}
