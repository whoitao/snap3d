package public

import (
	"context"
	"os"
	"testing"
	"time"

	corestore "github.com/whoitao/snap3d/apps/goapi/internal/store"
)

func TestPublicPostgresIntegration(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL 未配置，跳过公开只读 PostgreSQL 集成测试")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	db, err := corestore.Open(ctx, databaseURL, corestore.PoolOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	store := NewPGStore(db.Pool, time.Now)
	languages, err := store.ListLanguages(ctx)
	if err != nil {
		t.Fatalf("ListLanguages: %v", err)
	}
	locale := ResolveContentLocale("", "", languages)
	query := LibraryQuery{Limit: 1}

	assert := func(name string, err error) {
		t.Helper()
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	_, err = store.ListPublicProjectTypes(ctx, locale)
	assert("ListPublicProjectTypes", err)
	_, err = store.ListPublicAssets(ctx, query, locale)
	assert("ListPublicAssets", err)
	_, err = store.ListPublicMaterials(ctx, query, locale)
	assert("ListPublicMaterials", err)
	_, err = store.ListPublicEnvironments(ctx, query, locale)
	assert("ListPublicEnvironments", err)
	_, err = store.ListPublicLights(ctx, query, locale)
	assert("ListPublicLights", err)
	_, err = store.ListPublicSceneTemplates(ctx, SceneTemplateQuery{}, locale)
	assert("ListPublicSceneTemplates", err)
	_, err = store.ListFeaturedPublicProjects(ctx)
	assert("ListFeaturedPublicProjects", err)
	_, err = store.FindPublicProjectBySlug(ctx, "contract-missing-slug", locale)
	assert("FindPublicProjectBySlug", err)
	status, err := store.GetPublicShareStatus(ctx, "0000000000000000")
	assert("GetPublicShareStatus", err)
	if status != ShareStatusMissing {
		t.Errorf("missing share status = %q", status)
	}
	_, err = store.FindPublicProjectByShareToken(ctx, "0000000000000000", locale)
	assert("FindPublicProjectByShareToken", err)
	_, err = store.FindAssetModelByID(ctx, "00000000-0000-0000-0000-000000000000")
	assert("FindAssetModelByID", err)
	_, err = store.FindProjectModelByID(ctx, "00000000-0000-0000-0000-000000000000")
	assert("FindProjectModelByID", err)
}
