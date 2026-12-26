package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

const maxActiveApiKeysPerUser = 10

type apiKeyCreated struct {
	ApiKey
	KeyPreview string `json:"keyPreview"`
}

func (h *Handler) listApiKeys(c *gin.Context) {
	user, ok := CurrentUser(c)
	if !ok {
		unauthenticatedJSON(c, h.now)
		return
	}
	items, err := h.store.ListApiKeys(c.Request.Context(), user.ID)
	if err != nil {
		log.Printf("[snap3d-api] list api keys failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	successJSON(c, h.now, http.StatusOK, gin.H{"items": items})
}

func (h *Handler) createApiKey(c *gin.Context) {
	user, ok := CurrentUser(c)
	if !ok {
		unauthenticatedJSON(c, h.now)
		return
	}
	object, bodyErr := readJSONObject(c)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}
	input, bodyErr := parseCreateApiKey(object)
	if bodyErr != nil {
		failJSON(c, h.now, response.CodeValidationFailed, http.StatusBadRequest, bodyErr.Message, bodyErr.Fields)
		return
	}

	activeCount, err := h.store.CountActiveApiKeys(c.Request.Context(), user.ID)
	if err != nil {
		log.Printf("[snap3d-api] count api keys failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if activeCount >= maxActiveApiKeysPerUser {
		failJSON(c, h.now, response.CodeQuotaExceeded, http.StatusUnprocessableEntity,
			"有效 API Key 数量已达上限 10，请先撤销旧密钥", nil)
		return
	}

	random := make([]byte, 24)
	if _, err := rand.Read(random); err != nil {
		internalErrorJSON(c, h.now)
		return
	}
	plaintext := input.Prefix + base64.RawURLEncoding.EncodeToString(random)
	sum := sha256.Sum256([]byte(plaintext))
	keyHash := hex.EncodeToString(sum[:])

	created, err := h.store.CreateApiKey(c.Request.Context(), user.ID, ApiKeyInput{
		Name:          input.Name,
		Prefix:        input.Prefix,
		Scopes:        input.Scopes,
		ExpiresInDays: input.ExpiresInDays,
	}, keyHash)
	if err != nil {
		log.Printf("[snap3d-api] create api key failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}

	h.audit(c, AuditEntry{
		ActorID:    pointer(user.ID),
		ActorEmail: pointer(user.Email),
		Action:     auditApiKeyCreate,
		TargetType: pointer("api_key"),
		TargetID:   pointer(created.ID),
		Metadata: map[string]any{
			"prefix": created.Prefix,
			"name":   created.Name,
			"scopes": created.Scopes,
		},
	})
	successJSON(c, h.now, http.StatusCreated, apiKeyCreated{ApiKey: *created, KeyPreview: plaintext})
}

func (h *Handler) revokeApiKey(c *gin.Context) {
	user, ok := CurrentUser(c)
	if !ok {
		unauthenticatedJSON(c, h.now)
		return
	}
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}
	revoked, err := h.store.RevokeApiKey(c.Request.Context(), user.ID, id)
	if err != nil {
		log.Printf("[snap3d-api] revoke api key failed: %v", err)
		internalErrorJSON(c, h.now)
		return
	}
	if !revoked {
		failJSON(c, h.now, response.CodeNotFound, http.StatusNotFound, "", nil)
		return
	}
	h.audit(c, AuditEntry{
		ActorID:    pointer(user.ID),
		ActorEmail: pointer(user.Email),
		Action:     auditApiKeyRevoke,
		TargetType: pointer("api_key"),
		TargetID:   pointer(id),
	})
	successJSON(c, h.now, http.StatusOK, gin.H{"ok": true})
}
