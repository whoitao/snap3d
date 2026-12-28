package showcase

import (
	"log"
	"net/http"
	"regexp"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/response"
)

var shareTokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)

func (h *Handler) Register(router *gin.Engine) {
	router.POST("/v1/showcase/share/:token/room-token", h.issueRoomToken)
}

func (h *Handler) issueRoomToken(c *gin.Context) {
	// 房间凭证包含身份与签名，绝不能进入 CDN 或浏览器缓存。
	c.Header("Cache-Control", "no-store")
	token := c.Param("token")
	if !shareTokenPattern.MatchString(token) {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "分享链接不存在")
		return
	}
	if h.store == nil || h.jwtSecret == "" {
		h.fail(c, response.CodeInternalError, http.StatusInternalServerError, "")
		return
	}
	policy, err := h.store.FindShareRoomPolicy(c.Request.Context(), token)
	if err != nil {
		log.Printf("[snap3d-api] issue showcase room token: %v", err)
		h.fail(c, response.CodeInternalError, http.StatusInternalServerError, "")
		return
	}
	if policy == nil || policy.Status == ShareStatusMissing {
		h.fail(c, response.CodeNotFound, http.StatusNotFound, "分享链接不存在")
		return
	}
	if policy.Status == ShareStatusRevoked {
		h.fail(c, response.CodeShareRevoked, http.StatusGone, "分享链接已撤销或过期")
		return
	}
	if !policy.AllowMultiplayer {
		h.fail(c, response.CodeForbidden, http.StatusForbidden, "该分享未开启多人漫游")
		return
	}

	identity, role, err := h.identity(c)
	if err != nil {
		log.Printf("[snap3d-api] create showcase guest identity: %v", err)
		h.fail(c, response.CodeInternalError, http.StatusInternalServerError, "")
		return
	}
	maxPlayers := policy.MaxPlayers
	if maxPlayers < 1 || maxPlayers > MaxWalkers {
		maxPlayers = MaxWalkers
	}
	now := h.now()
	claims := RoomTokenClaims{
		RoomID:     policy.ProjectID,
		Revision:   policy.Revision,
		Identity:   identity,
		Role:       role,
		MaxPlayers: maxPlayers,
	}
	signed, err := SignRoomToken(claims, h.jwtSecret, now)
	if err != nil {
		log.Printf("[snap3d-api] sign showcase room token: %v", err)
		h.fail(c, response.CodeInternalError, http.StatusInternalServerError, "")
		return
	}
	c.JSON(http.StatusOK, response.OKAt(RoomTokenResult{
		RoomID:        claims.RoomID,
		Token:         signed,
		ExpiresAt:     now.Add(RoomTokenTTL).UTC().Format(time.RFC3339),
		Identity:      identity,
		Role:          role,
		SceneRevision: policy.Revision,
		Limits:        RoomTokenLimit{MaxPlayers: maxPlayers},
	}, now))
}

func (h *Handler) identity(c *gin.Context) (Identity, string, error) {
	user := h.resolveUser(c)
	if user == nil {
		identity, err := newGuestIdentity()
		return identity, "spectator", err
	}
	displayName := user.DisplayName
	if displayName == "" {
		displayName = "玩家"
	}
	return Identity{
		ID:          user.ID,
		DisplayName: displayName,
		AvatarURL:   user.AvatarURL,
		Color:       identityColor(user.ID),
	}, "walker", nil
}

func (h *Handler) fail(c *gin.Context, code, status int, message string) {
	if message == "" {
		c.JSON(status, response.LocalizedFailAt(code, c.GetHeader("Accept-Language"), nil, h.now()))
		return
	}
	c.JSON(status, response.FailAt(code, message, nil, h.now()))
}
