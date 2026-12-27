package showcase

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestRoomTokenRoundTripAndExpiry(t *testing.T) {
	now := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	claims := RoomTokenClaims{
		RoomID:     "77777777-7777-4777-8777-777777777777",
		Revision:   7,
		Identity:   Identity{ID: "user-1", DisplayName: "Player", Color: "#38bdf8"},
		Role:       "walker",
		MaxPlayers: 20,
	}
	token, err := SignRoomToken(claims, "secret", now)
	if err != nil {
		t.Fatalf("SignRoomToken: %v", err)
	}
	verified, err := VerifyRoomToken(token, "secret", now)
	if err != nil {
		t.Fatalf("VerifyRoomToken: %v", err)
	}
	if verified.RoomID != claims.RoomID || verified.Identity.ID != claims.Identity.ID || verified.Role != "walker" || verified.MaxPlayers != 20 {
		t.Fatalf("claims mismatch: %+v", verified)
	}
	if verified.ExpiresAt != now.Add(15*time.Minute).UnixMilli() {
		t.Fatalf("exp = %d", verified.ExpiresAt)
	}
	if _, err := VerifyRoomToken(token, "secret", now.Add(15*time.Minute)); !errors.Is(err, expiredRoomToken) {
		t.Fatalf("expiry error = %v", err)
	}
	if _, err := VerifyRoomToken(token, "wrong-secret", now); !errors.Is(err, invalidRoomToken) {
		t.Fatalf("wrong secret error = %v", err)
	}
	parts := strings.Split(token, ".")
	if _, err := VerifyRoomToken(parts[0]+"x."+parts[1], "secret", now); !errors.Is(err, invalidRoomToken) {
		t.Fatalf("tampered token error = %v", err)
	}
}

func TestVerifyRoomTokenRejectsInvalidClaims(t *testing.T) {
	now := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	base := RoomTokenClaims{
		RoomID:     "room",
		Revision:   1,
		Identity:   Identity{ID: "guest-1"},
		Role:       "spectator",
		MaxPlayers: 20,
	}
	for name, mutate := range map[string]func(*RoomTokenClaims){
		"role":      func(claims *RoomTokenClaims) { claims.Role = "admin" },
		"revision":  func(claims *RoomTokenClaims) { claims.Revision = 0 },
		"max lower": func(claims *RoomTokenClaims) { claims.MaxPlayers = 0 },
		"max upper": func(claims *RoomTokenClaims) { claims.MaxPlayers = 21 },
	} {
		t.Run(name, func(t *testing.T) {
			claims := base
			mutate(&claims)
			token, err := SignRoomToken(claims, "secret", now)
			if err != nil {
				t.Fatalf("SignRoomToken: %v", err)
			}
			if _, err := VerifyRoomToken(token, "secret", now); !errors.Is(err, invalidRoomToken) {
				t.Fatalf("error = %v", err)
			}
		})
	}
}
