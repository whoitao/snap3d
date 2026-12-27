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

// SignRoomToken 使用与登录会话相同的 HMAC 密钥签发短期、可自校验的房间凭证。
func SignRoomToken(claims RoomTokenClaims, secret string, now time.Time) (string, error) {
	if secret == "" || claims.RoomID == "" || claims.Identity.ID == "" {
		return "", invalidRoomToken
	}
	claims.ExpiresAt = now.Add(15 * time.Minute).UnixMilli()
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(encoded))
	return encoded + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}

func VerifyRoomToken(value, secret string, now time.Time) (*RoomTokenClaims, error) {
	parts := strings.Split(value, ".")
	if len(parts) != 2 || secret == "" {
		return nil, invalidRoomToken
	}
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(parts[0]))
	expected := mac.Sum(nil)
	actual, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(actual, expected) {
		return nil, invalidRoomToken
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, invalidRoomToken
	}
	var claims RoomTokenClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return nil, invalidRoomToken
	}
	if claims.RoomID == "" || claims.Identity.ID == "" || claims.Revision < 1 || claims.MaxPlayers < 1 || claims.MaxPlayers > MaxWalkers || (claims.Role != "walker" && claims.Role != "spectator") {
		return nil, invalidRoomToken
	}
	if claims.ExpiresAt <= now.UnixMilli() {
		return nil, expiredRoomToken
	}
	return &claims, nil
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
