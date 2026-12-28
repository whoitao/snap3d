package showcase

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

var (
	invalidRoomToken = errors.New("invalid room token")
	expiredRoomToken = errors.New("room token expired")
)

const (
	// RoomTokenTTL 与前端 token 续签周期一致；过期后客户端重新调用 room-token。
	RoomTokenTTL = 15 * time.Minute

	roomTokenIssuer   = "snap3d"
	roomTokenAudience = "authenticated"
	roomTokenRole     = "authenticated"
	roomTopicPrefix   = "room:"
)

// RoomTopic 返回 Realtime 私有频道名，与 RLS 策略里的 realtime.topic() 对齐。
func RoomTopic(projectID string) string { return roomTopicPrefix + projectID }

type roomJWTHeader struct {
	Alg string `json:"alg"`
	Typ string `json:"typ"`
}

// roomJWTClaims 是 Supabase Realtime 能识别的 HS256 JWT 负载。
type roomJWTClaims struct {
	Issuer     string `json:"iss"`
	Subject    string `json:"sub"`
	Audience   string `json:"aud"`
	Role       string `json:"role"`
	Room       string `json:"room"`
	Walk       string `json:"walk"`
	Revision   int    `json:"rev"`
	MaxPlayers int    `json:"max"`
	IssuedAt   int64  `json:"iat"`
	ExpiresAt  int64  `json:"exp"`
}

// SignRoomToken 用 Supabase legacy JWT secret 签发短期房间凭证。
// 客户端拿它调用 realtime.setAuth 后，才能订阅同名私有频道。
func SignRoomToken(claims RoomTokenClaims, secret string, now time.Time) (string, error) {
	if secret == "" || claims.RoomID == "" || claims.Identity.ID == "" {
		return "", invalidRoomToken
	}
	expiresAt := now.Add(RoomTokenTTL)
	header, err := json.Marshal(roomJWTHeader{Alg: "HS256", Typ: "JWT"})
	if err != nil {
		return "", err
	}
	payload, err := json.Marshal(roomJWTClaims{
		Issuer:     roomTokenIssuer,
		Subject:    claims.Identity.ID,
		Audience:   roomTokenAudience,
		Role:       roomTokenRole,
		Room:       RoomTopic(claims.RoomID),
		Walk:       claims.Role,
		Revision:   claims.Revision,
		MaxPlayers: claims.MaxPlayers,
		IssuedAt:   now.Unix(),
		ExpiresAt:  expiresAt.Unix(),
	})
	if err != nil {
		return "", err
	}
	signingInput := encodeSegment(header) + "." + encodeSegment(payload)
	return signingInput + "." + encodeSegment(signSegment(signingInput, secret)), nil
}

func VerifyRoomToken(value, secret string, now time.Time) (*RoomTokenClaims, error) {
	parts := strings.Split(value, ".")
	if len(parts) != 3 || secret == "" {
		return nil, invalidRoomToken
	}
	var header roomJWTHeader
	if err := decodeSegment(parts[0], &header); err != nil || header.Alg != "HS256" {
		return nil, invalidRoomToken
	}
	actual, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || !hmac.Equal(actual, signSegment(parts[0]+"."+parts[1], secret)) {
		return nil, invalidRoomToken
	}
	var claims roomJWTClaims
	if err := decodeSegment(parts[1], &claims); err != nil {
		return nil, invalidRoomToken
	}
	if claims.Issuer != roomTokenIssuer || claims.Audience != roomTokenAudience || claims.Role != roomTokenRole {
		return nil, invalidRoomToken
	}
	if claims.Subject == "" || !strings.HasPrefix(claims.Room, roomTopicPrefix) || len(claims.Room) == len(roomTopicPrefix) {
		return nil, invalidRoomToken
	}
	if claims.Revision < 1 || claims.MaxPlayers < 1 || claims.MaxPlayers > MaxWalkers || (claims.Walk != "walker" && claims.Walk != "spectator") {
		return nil, invalidRoomToken
	}
	if claims.ExpiresAt*1000 <= now.UnixMilli() {
		return nil, expiredRoomToken
	}
	return &RoomTokenClaims{
		RoomID:     strings.TrimPrefix(claims.Room, roomTopicPrefix),
		Revision:   claims.Revision,
		Identity:   Identity{ID: claims.Subject},
		Role:       claims.Walk,
		MaxPlayers: claims.MaxPlayers,
		ExpiresAt:  claims.ExpiresAt * 1000,
	}, nil
}

func signSegment(input, secret string) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(input))
	return mac.Sum(nil)
}

func encodeSegment(value []byte) string {
	return base64.RawURLEncoding.EncodeToString(value)
}

func decodeSegment(value string, target any) error {
	raw, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, target)
}

func newGuestIdentity() (Identity, error) {
	bytes := make([]byte, 8)
	if _, err := rand.Read(bytes); err != nil {
		return Identity{}, err
	}
	id := "guest-" + hex.EncodeToString(bytes)
	return Identity{ID: id, DisplayName: "游客", Color: identityColor(id)}, nil
}

func identityColor(id string) string {
	palette := []string{"#38bdf8", "#a78bfa", "#34d399", "#fb923c", "#f472b6", "#facc15"}
	digest := sha256.Sum256([]byte(id))
	return palette[int(digest[0])%len(palette)]
}
