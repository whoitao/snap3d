package projects

import (
	"context"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/content"
)

const MaxActiveShares = 5

type Store interface {
	List(ctx context.Context, ownerID string, query ListQuery) ([]ProjectSummary, int, error)
	Count(ctx context.Context, ownerID string) (int, error)
	Find(ctx context.Context, id, ownerID string) (*Project, error)
	FindMeta(ctx context.Context, id, ownerID string) (*ProjectMeta, error)
	Create(ctx context.Context, ownerID string, input CreateInput) (*ProjectSummary, error)
	Copy(ctx context.Context, id, ownerID, name string) (*ProjectSummary, error)
	Update(ctx context.Context, id, ownerID string, input UpdateInput) (*ProjectSummary, error)
	SaveScene(ctx context.Context, id, ownerID string, input UpdateInput, expectedRevision int) (SaveResult, error)
	SoftDelete(ctx context.Context, id, ownerID string) (bool, error)
	Exists(ctx context.Context, id string) (bool, error)
	Publish(ctx context.Context, existing *Project, ownerID, visibility string, thumbnailURL *string, thumbnailSet bool) (*ProjectSummary, error)
	Unpublish(ctx context.Context, id, ownerID string) (*ProjectSummary, error)
	ListShares(ctx context.Context, id, ownerID string) ([]Share, bool, error)
	CreateShare(ctx context.Context, id, ownerID string, expiresAt *time.Time) (Share, string, error)
	UpdateShare(ctx context.Context, id, shareID, ownerID string, patch SharePatch) (*Share, error)
	RevokeShare(ctx context.Context, id, shareID, ownerID string) (bool, error)
	ListVersions(ctx context.Context, id string, page, limit int) ([]VersionSummary, int, error)
	FindVersion(ctx context.Context, id, versionID string) (*Version, error)
	DeleteVersion(ctx context.Context, id, ownerID, versionID string) (bool, error)
	RestoreVersion(ctx context.Context, id, ownerID, versionID string, input RestoreInput) (RestoreResult, error)
	ThumbnailReferenced(ctx context.Context, path string) (bool, error)
	TextureUsage(ctx context.Context, projectID string) (Usage, error)
	RecordTexture(ctx context.Context, projectID, ownerID, path string, bytes int64, mimeType string) error
}

type ModelStore interface {
	RecordModel(ctx context.Context, input RecordModelInput) (*ModelManifest, error)
	ModelUsage(ctx context.Context, projectID string) (Usage, error)
	ProjectModelCatalog(ctx context.Context, projectID string) (*ModelCatalog, error)
	ListAdminModels(ctx context.Context, query AdminModelQuery) ([]AdminModel, int, error)
	DeleteAdminModel(ctx context.Context, id string) (*AdminModel, error)
}

type AssetModelStore interface {
	FindAssetModel(ctx context.Context, id string) (*AssetModel, error)
	FindAssetModelByKey(ctx context.Context, key string) (*AssetModel, error)
	FindAssetModelManifest(ctx context.Context, id string) (*ModelManifest, error)
	ListAssetModels(ctx context.Context, query AssetModelQuery) ([]AssetModel, int, error)
	RecordAssetModel(ctx context.Context, input RecordAssetModelInput) (*AssetModel, error)
	UpdateAssetModel(ctx context.Context, id string, patch AssetModelPatch) (*AssetModel, error)
	RemoveAssetModel(ctx context.Context, id string) error
}

// ContentStore 只声明 P5 所需能力，避免扩大 P4 的 content.Store 及其测试 fake。
type ContentStore interface {
	ResolveLocale(ctx context.Context, requested, acceptLanguage string) (string, error)
	FindProjectTypeByID(ctx context.Context, id, displayLocale string) (*content.ProjectTypeView, error)
	FindDefaultSceneTemplate(ctx context.Context, projectTypeID string) (*content.SceneTemplateView, error)
	CreateUserAsset(ctx context.Context, input content.UserAssetInput, displayLocale string) (*content.AssetPresetView, error)
	ListUserAssets(ctx context.Context, ownerID string, query content.UserAssetQuery, displayLocale string) ([]content.AssetPresetView, int, error)
	ListSceneTemplates(ctx context.Context, query content.SceneTemplateQuery, displayLocale string) ([]content.SceneTemplateView, int, error)
	FindSceneTemplateByID(ctx context.Context, id, displayLocale string) (*content.SceneTemplateView, error)
	FindSceneTemplateByKey(ctx context.Context, key string) (*content.SceneTemplateView, error)
	CreateSceneTemplate(ctx context.Context, input content.SceneTemplateInput, displayLocale string) (*content.SceneTemplateView, error)
	UpdateSceneTemplate(ctx context.Context, id string, patch content.SceneTemplatePatch, displayLocale string) (*content.SceneTemplateView, error)
	FindMaterialByID(ctx context.Context, id, displayLocale string) (*content.MaterialView, error)
	FindAssetByKey(ctx context.Context, key string) (*content.AssetPresetView, error)
	CreateAsset(ctx context.Context, input content.AssetInput, displayLocale string) (*content.AssetPresetView, error)
	ListAdminProjects(ctx context.Context, query content.AdminProjectQuery, displayLocale string) ([]content.AdminProjectView, int, error)
	FindAdminProjectByID(ctx context.Context, id string) (*content.AdminProjectView, error)
	UnpublishAdminProject(ctx context.Context, id string) (*content.AdminProjectView, error)
	UpdateFeaturedProject(ctx context.Context, id string, patch content.FeaturedPatch) (*content.AdminProjectView, error)
	ShowcaseStats(ctx context.Context) (*content.ShowcaseStats, error)
}
