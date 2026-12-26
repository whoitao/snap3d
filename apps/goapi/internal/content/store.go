package content

import (
	"context"
	"encoding/json"
)

// Store 是后台内容域的数据访问接口；每个方法只做单表或单领域查询。
type Store interface {
	ResolveLocale(ctx context.Context, requested, acceptLanguage string) (string, error)
	ListProjectTypes(ctx context.Context, query ProjectTypeQuery, displayLocale string) ([]ProjectTypeView, int, error)
	FindProjectTypeByID(ctx context.Context, id, displayLocale string) (*ProjectTypeView, error)
	FindProjectTypeByCode(ctx context.Context, code string) (*ProjectTypeView, error)
	CreateProjectType(ctx context.Context, input ProjectTypeInput, displayLocale string) (*ProjectTypeView, error)
	UpdateProjectType(ctx context.Context, id string, patch ProjectTypePatch, displayLocale string) (*ProjectTypeView, error)

	ListAssets(ctx context.Context, query AssetQuery, displayLocale string) ([]AssetPresetView, int, error)
	FindAssetByID(ctx context.Context, id, displayLocale string) (*AssetPresetView, error)
	FindAssetByKey(ctx context.Context, key string) (*AssetPresetView, error)
	CreateAsset(ctx context.Context, input AssetInput, displayLocale string) (*AssetPresetView, error)
	UpdateAsset(ctx context.Context, id string, patch AssetPatch, displayLocale, reviewerID string) (*AssetPresetView, error)
	ImportManifests(ctx context.Context, manifests []any, dryRun bool, displayLocale string) (*ManifestImportResult, error)

	ListMaterials(ctx context.Context, query MaterialQuery, displayLocale string) ([]MaterialView, int, error)
	FindMaterialByID(ctx context.Context, id, displayLocale string) (*MaterialView, error)
	FindMaterialByKey(ctx context.Context, key string) (*MaterialView, error)
	CreateMaterial(ctx context.Context, input MaterialInput, displayLocale string) (*MaterialView, error)
	UpdateMaterial(ctx context.Context, id string, patch MaterialPatch, displayLocale string) (*MaterialView, error)

	ListEnvironments(ctx context.Context, query EnvironmentQuery, displayLocale string) ([]EnvironmentView, int, error)
	FindEnvironmentByID(ctx context.Context, id, displayLocale string) (*EnvironmentView, error)
	FindEnvironmentByKey(ctx context.Context, key string) (*EnvironmentView, error)
	CreateEnvironment(ctx context.Context, input EnvironmentInput, displayLocale string) (*EnvironmentView, error)
	UpdateEnvironment(ctx context.Context, id string, patch EnvironmentPatch, displayLocale string) (*EnvironmentView, error)

	ListLights(ctx context.Context, query LightQuery, displayLocale string) ([]LightView, int, error)
	FindLightByID(ctx context.Context, id, displayLocale string) (*LightView, error)
	FindLightByKey(ctx context.Context, key string) (*LightView, error)
	CreateLight(ctx context.Context, input LightInput, displayLocale string) (*LightView, error)
	UpdateLight(ctx context.Context, id string, patch LightPatch, displayLocale string) (*LightView, error)

	ListTranslations(ctx context.Context, entity, entityID string) (*TranslationMatrix, error)
	UpsertTranslation(ctx context.Context, entity, entityID, locale string, input TranslationInput) (string, error)
	DeleteTranslation(ctx context.Context, entity, entityID, locale string) (string, error)

	ListThumbnailJobs(ctx context.Context, query ThumbnailJobQuery) ([]ThumbnailJobView, int, error)
	EnqueueThumbnailJobs(ctx context.Context, input CreateThumbnailJobsInput, requestedBy string) ([]ThumbnailJobView, error)
	UpdateThumbnailJob(ctx context.Context, id string, patch ThumbnailJobPatch) (*ThumbnailJobView, error)
	ThumbnailCoverage(ctx context.Context) (*ThumbnailCoverage, error)
}

// TranslationRecord 是展示文本；nil 表示缺少该语言的翻译。
type TranslationRecord struct {
	Name        string
	Description *string
}

// materialParamsRaw 返回素材引用材质的参数；无材质时返回 nil。
func materialParamsRaw(ctx context.Context, executor dbExecutor, materialID *string) (json.RawMessage, error) {
	if materialID == nil || *materialID == "" {
		return nil, nil
	}
	var raw json.RawMessage
	err := executor.QueryRow(ctx, `select params from materials where id::text = $1 limit 1`, *materialID).Scan(&raw)
	if err != nil {
		if isNoRows(err) {
			return nil, nil
		}
		return nil, err
	}
	return raw, nil
}
