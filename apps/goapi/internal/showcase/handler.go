package showcase

import (
	"context"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	ShareStatusOK      = "ok"
	ShareStatusRevoked = "revoked"
	ShareStatusMissing = "missing"
	MaxWalkers         = 20
)

// SharePolicy 是签发房间凭证所需的最小分享信息。
type SharePolicy struct {
	ProjectID        string
	Revision         int
	Status           string
	AllowMultiplayer bool
	MaxPlayers       int
}

type Store interface {
	FindShareRoomPolicy(ctx context.Context, token string) (*SharePolicy, error)
}

// User 是可选登录身份；nil 表示游客，只能围观。
type User struct {
	ID          string
	DisplayName string
	AvatarURL   *string
}

type Identity struct {
	ID          string  `json:"id"`
	DisplayName string  `json:"displayName"`
	AvatarURL   *string `json:"avatarUrl"`
	Color       string  `json:"color"`
}

type RoomTokenClaims struct {
	RoomID     string   `json:"roomId"`
	Revision   int      `json:"revision"`
	Identity   Identity `json:"identity"`
	Role       string   `json:"role"`
	MaxPlayers int      `json:"maxPlayers"`
	ExpiresAt  int64    `json:"exp"`
}

type RoomTokenResult struct {
	RoomID        string         `json:"roomId"`
	Token         string         `json:"token"`
	ExpiresAt     string         `json:"expiresAt"`
	Identity      Identity       `json:"identity"`
	Role          string         `json:"role"`
	SceneRevision int            `json:"sceneRevision"`
	Limits        RoomTokenLimit `json:"limits"`
}

type RoomTokenLimit struct {
	MaxPlayers int `json:"maxPlayers"`
}

type Options struct {
	Store         Store
	SessionSecret string
	Now           func() time.Time
	ResolveUser   func(*gin.Context) *User
}

type Handler struct {
	store       Store
	secret      string
	now         func() time.Time
	resolveUser func(*gin.Context) *User
}

func NewHandler(options Options) *Handler {
	if options.Now == nil {
		options.Now = time.Now
	}
	if options.ResolveUser == nil {
		options.ResolveUser = func(*gin.Context) *User { return nil }
	}
	return &Handler{
		store:       options.Store,
		secret:      options.SessionSecret,
		now:         options.Now,
		resolveUser: options.ResolveUser,
	}
}
