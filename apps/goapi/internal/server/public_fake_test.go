package server

import (
	"context"

	"github.com/whoitao/snap3d/apps/goapi/internal/public"
)

type fakePublicStore struct {
	languages         []public.Language
	projectTypes      []public.PublicProjectType
	assets            []public.PublicAsset
	materials         []public.PublicMaterial
	environments      []public.PublicEnvironment
	lights            []public.PublicLight
	templates         []public.PublicSceneTemplate
	featured          []public.PublicFeaturedProject
	showcase          *public.PublicShowcase
	shareStatuses     map[string]string
	shareResult       public.ShareLookup
	assetModel        *public.ModelManifest
	projectModel      *public.ModelManifest
	contentErr        error
	modelErr          error
	auditErr          error
	languageCalls     int
	localeQueries     []string
	libraryQueries    []public.LibraryQuery
	templateQueries   []public.SceneTemplateQuery
	slugQueries       []string
	statusQueries     []string
	shareQueries      []string
	assetModelCalls   int
	projectModelCalls int
	audits            []public.AuditEntry
}

func (f *fakePublicStore) ListLanguages(context.Context) ([]public.Language, error) {
	f.languageCalls++
	return f.languages, f.contentErr
}

func (f *fakePublicStore) ListPublicProjectTypes(_ context.Context, locale string) ([]public.PublicProjectType, error) {
	f.localeQueries = append(f.localeQueries, locale)
	return f.projectTypes, f.contentErr
}

func (f *fakePublicStore) ListPublicAssets(_ context.Context, query public.LibraryQuery, locale string) ([]public.PublicAsset, error) {
	f.libraryQueries = append(f.libraryQueries, query)
	f.localeQueries = append(f.localeQueries, locale)
	return f.assets, f.contentErr
}

func (f *fakePublicStore) ListPublicMaterials(_ context.Context, query public.LibraryQuery, locale string) ([]public.PublicMaterial, error) {
	f.libraryQueries = append(f.libraryQueries, query)
	f.localeQueries = append(f.localeQueries, locale)
	return f.materials, f.contentErr
}

func (f *fakePublicStore) ListPublicEnvironments(_ context.Context, query public.LibraryQuery, locale string) ([]public.PublicEnvironment, error) {
	f.libraryQueries = append(f.libraryQueries, query)
	f.localeQueries = append(f.localeQueries, locale)
	return f.environments, f.contentErr
}

func (f *fakePublicStore) ListPublicLights(_ context.Context, query public.LibraryQuery, locale string) ([]public.PublicLight, error) {
	f.libraryQueries = append(f.libraryQueries, query)
	f.localeQueries = append(f.localeQueries, locale)
	return f.lights, f.contentErr
}

func (f *fakePublicStore) ListPublicSceneTemplates(_ context.Context, query public.SceneTemplateQuery, locale string) ([]public.PublicSceneTemplate, error) {
	f.templateQueries = append(f.templateQueries, query)
	f.localeQueries = append(f.localeQueries, locale)
	return f.templates, f.contentErr
}

func (f *fakePublicStore) ListFeaturedPublicProjects(context.Context) ([]public.PublicFeaturedProject, error) {
	return f.featured, f.contentErr
}

func (f *fakePublicStore) FindPublicProjectBySlug(_ context.Context, slug, locale string) (*public.PublicShowcase, error) {
	f.slugQueries = append(f.slugQueries, slug)
	f.localeQueries = append(f.localeQueries, locale)
	return f.showcase, f.contentErr
}

func (f *fakePublicStore) GetPublicShareStatus(_ context.Context, token string) (string, error) {
	f.statusQueries = append(f.statusQueries, token)
	if f.contentErr != nil {
		return "", f.contentErr
	}
	if status := f.shareStatuses[token]; status != "" {
		return status, nil
	}
	return public.ShareStatusMissing, nil
}

func (f *fakePublicStore) FindPublicProjectByShareToken(_ context.Context, token, locale string) (public.ShareLookup, error) {
	f.shareQueries = append(f.shareQueries, token)
	f.localeQueries = append(f.localeQueries, locale)
	return f.shareResult, f.contentErr
}

func (f *fakePublicStore) FindAssetModelByID(context.Context, string) (*public.ModelManifest, error) {
	f.assetModelCalls++
	return f.assetModel, f.modelErr
}

func (f *fakePublicStore) FindProjectModelByID(context.Context, string) (*public.ModelManifest, error) {
	f.projectModelCalls++
	return f.projectModel, f.modelErr
}

func (f *fakePublicStore) WriteAudit(_ context.Context, entry public.AuditEntry) error {
	f.audits = append(f.audits, entry)
	return f.auditErr
}

func contractLanguages() []public.Language {
	return []public.Language{
		{Code: "zh-CN", NativeName: "简体中文", Direction: "ltr", IsEnabled: true, IsDefault: true, SortOrder: 1, CreatedAt: "2025-01-01T00:00:00.000Z", UpdatedAt: "2025-01-01T00:00:00.000Z"},
		{Code: "en-US", NativeName: "English", Direction: "ltr", IsEnabled: true, IsDefault: false, SortOrder: 2, CreatedAt: "2025-01-01T00:00:00.000Z", UpdatedAt: "2025-01-01T00:00:00.000Z"},
	}
}
