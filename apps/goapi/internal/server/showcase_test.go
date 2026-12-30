package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/projects"
	"github.com/whoitao/snap3d/apps/goapi/internal/showcase"
)

const (
	testShareID   = "99999999-9999-4999-8999-999999999999"
	testJWTSecret = "snap3d-contract-realtime-jwt-secret"
)

type fakeShowcaseStore struct {
	policy *showcase.SharePolicy
}

func (f *fakeShowcaseStore) FindShareRoomPolicy(context.Context, string) (*showcase.SharePolicy, error) {
	return f.policy, nil
}

func TestShowcaseRoomTokenRolesAndPolicy(t *testing.T) {
	validPolicy := showcase.SharePolicy{
		ProjectID:        testProjectID,
		Revision:         7,
		Status:           showcase.ShareStatusOK,
		AllowMultiplayer: true,
		MaxPlayers:       20,
	}
	tests := []struct {
		name       string
		policy     showcase.SharePolicy
		headers    map[string]string
		wantStatus int
		wantRole   string
	}{
		{name: "guest spectator", policy: validPolicy, wantStatus: http.StatusOK, wantRole: "spectator"},
		{name: "logged walker", policy: validPolicy, headers: webHeaders(legacyWebUser(), ""), wantStatus: http.StatusOK, wantRole: "walker"},
		{name: "multiplayer disabled", policy: showcase.SharePolicy{Status: showcase.ShareStatusOK}, wantStatus: http.StatusForbidden},
		{name: "revoked or expired", policy: showcase.SharePolicy{Status: showcase.ShareStatusRevoked, AllowMultiplayer: true}, wantStatus: http.StatusGone},
		{name: "missing", policy: showcase.SharePolicy{Status: showcase.ShareStatusMissing}, wantStatus: http.StatusNotFound},
	}
	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			policy := testCase.policy
			router := NewRouter(Options{
				Now:               func() time.Time { return contractNow },
				AuthStore:         seededAuthStore(),
				SessionSecret:     testSessionSecret,
				SupabaseJWTSecret: testJWTSecret,
				ShowcaseStore:     &fakeShowcaseStore{policy: &policy},
			})
			rec := jsonRequest(router, http.MethodPost, "/v1/showcase/share/"+testShareToken+"/room-token", "", testCase.headers)
			if rec.Code != testCase.wantStatus {
				t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
			}
			if rec.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
			}
			if testCase.wantStatus != http.StatusOK {
				return
			}
			var envelope struct {
				Data showcase.RoomTokenResult `json:"data"`
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &envelope); err != nil {
				t.Fatalf("decode response: %v", err)
			}
			if envelope.Data.Role != testCase.wantRole || envelope.Data.RoomID != testProjectID || envelope.Data.SceneRevision != 7 || envelope.Data.Limits.MaxPlayers != 20 {
				t.Fatalf("room data = %+v", envelope.Data)
			}
			if testCase.wantRole == "spectator" && !strings.HasPrefix(envelope.Data.Identity.ID, "guest-") {
				t.Fatalf("guest identity = %q", envelope.Data.Identity.ID)
			}
			claims, err := showcase.VerifyRoomToken(envelope.Data.Token, testJWTSecret, contractNow)
			if err != nil || claims.Role != testCase.wantRole || claims.RoomID != testProjectID {
				t.Fatalf("claims = %+v, error = %v", claims, err)
			}
			if parts := strings.Split(envelope.Data.Token, "."); len(parts) != 3 {
				t.Fatalf("room token is not a JWT: %q", envelope.Data.Token)
			}
		})
	}
}

type fakeShareSettingsStore struct {
	projects.Store
	patch projects.SharePatch
	calls int
}

func (f *fakeShareSettingsStore) UpdateShare(_ context.Context, id, shareID, ownerID string, patch projects.SharePatch) (*projects.Share, error) {
	f.calls++
	f.patch = patch
	return &projects.Share{ID: shareID, Token: testShareToken, Mode: "view", URL: "/share/" + testShareToken, AllowMultiplayer: *patch.AllowMultiplayer, MaxPlayers: *patch.MaxPlayers}, nil
}

func TestUpdateShareMultiplayerSettings(t *testing.T) {
	ultraUser := legacyWebUser()
	ultraUser.RoleCode = "ultra"
	// 会话中间件按 ID 回查 auth store 取角色，ultra 用户需要先注册进 store。
	ultraStore := seededAuthStore()
	ultraStore.addUser(ultraUser, fixturePasswordHashForTest())
	store := &fakeShareSettingsStore{}
	router := NewRouter(Options{
		Now:           func() time.Time { return contractNow },
		AuthStore:     ultraStore,
		SessionSecret: testSessionSecret,
		ProjectStore:  store,
	})
	headers := webHeaders(ultraUser, "csrf-web")
	rec := jsonRequest(router, http.MethodPatch, "/v1/projects/"+testProjectID+"/shares/"+testShareID, `{"allowMultiplayer":true,"maxPlayers":12}`, headers)
	if rec.Code != http.StatusOK || store.calls != 1 {
		t.Fatalf("update status = %d, calls = %d, body = %s", rec.Code, store.calls, rec.Body.String())
	}
	if store.patch.AllowMultiplayer == nil || !*store.patch.AllowMultiplayer || store.patch.MaxPlayers == nil || *store.patch.MaxPlayers != 12 {
		t.Fatalf("patch = %+v", store.patch)
	}
	for _, body := range []string{`{}`, `{"maxPlayers":0}`, `{"maxPlayers":21}`, `{"allowMultiplayer":"yes"}`} {
		rec = jsonRequest(router, http.MethodPatch, "/v1/projects/"+testProjectID+"/shares/"+testShareID, body, headers)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("body %s: status = %d, response = %s", body, rec.Code, rec.Body.String())
		}
	}
	if store.calls != 1 {
		t.Fatalf("invalid requests reached store: %d", store.calls)
	}

	// 非 ultra 用户传 true 会被服务端强制关闭（与前端隐藏勾选双保险）。
	plainStore := &fakeShareSettingsStore{}
	plainRouter := NewRouter(Options{
		Now:           func() time.Time { return contractNow },
		AuthStore:     seededAuthStore(),
		SessionSecret: testSessionSecret,
		ProjectStore:  plainStore,
	})
	plainHeaders := webHeaders(legacyWebUser(), "csrf-web")
	rec = jsonRequest(plainRouter, http.MethodPatch, "/v1/projects/"+testProjectID+"/shares/"+testShareID, `{"allowMultiplayer":true,"maxPlayers":12}`, plainHeaders)
	if rec.Code != http.StatusOK {
		t.Fatalf("plain user update status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if plainStore.patch.AllowMultiplayer == nil || *plainStore.patch.AllowMultiplayer {
		t.Fatalf("plain user allowMultiplayer should be forced false, patch = %+v", plainStore.patch)
	}
}
