package content

import "encoding/json"

const (
	PermissionProjectTypesRead  = "project_types:read"
	PermissionProjectTypesWrite = "project_types:write"
	PermissionLibraryRead       = "library:read"
	PermissionLibraryWrite      = "library:write"
	PermissionLibraryReview     = "library:review"
)

const (
	auditProjectTypeCreate = "project_type.create"
	auditProjectTypeUpdate = "project_type.update"
	auditAssetCreate       = "asset.create"
	auditAssetUpdate       = "asset.update"
	auditAssetReview       = "asset.review"
	auditMaterialCreate    = "material.create"
	auditMaterialUpdate    = "material.update"
	auditEnvironmentCreate = "environment.create"
	auditEnvironmentUpdate = "environment.update"
	auditLightCreate       = "light.create"
	auditLightUpdate       = "light.update"
	auditTranslationUpdate = "translation.update"
	auditTranslationDelete = "translation.delete"
)

// TranslationStats 与 shared 的 translationStatsSchema 一致。
type TranslationStats struct {
	Total      int `json:"total"`
	Translated int `json:"translated"`
}

type ProjectTypeView struct {
	ID           string           `json:"id"`
	Code         string           `json:"code"`
	Name         string           `json:"name"`
	Description  *string          `json:"description"`
	Unit         string           `json:"unit"`
	DisplayUnit  string           `json:"displayUnit"`
	GridSize     float64          `json:"gridSize"`
	Config       json.RawMessage  `json:"config"`
	DefaultScene json.RawMessage  `json:"defaultScene"`
	CoverURL     *string          `json:"coverUrl"`
	IsActive     bool             `json:"isActive"`
	SortOrder    int              `json:"sortOrder"`
	Translations TranslationStats `json:"translations"`
	CreatedAt    string           `json:"createdAt"`
	UpdatedAt    string           `json:"updatedAt"`
}

type AssetPresetView struct {
	ID            string           `json:"id"`
	Key           string           `json:"key"`
	ProjectTypeID *string          `json:"projectTypeId"`
	Category      string           `json:"category"`
	Name          string           `json:"name"`
	Kind          string           `json:"kind"`
	Geometry      json.RawMessage  `json:"geometry"`
	MaterialID    *string          `json:"materialId"`
	ThumbnailURL  *string          `json:"thumbnailUrl"`
	TriangleCount *int             `json:"triangleCount"`
	FamilyKey     *string          `json:"familyKey"`
	VariantParams json.RawMessage  `json:"variantParams"`
	Tags          []string         `json:"tags"`
	IsSystem      bool             `json:"isSystem"`
	IsActive      bool             `json:"isActive"`
	SortOrder     int              `json:"sortOrder"`
	Source        string           `json:"source"`
	ReviewStatus  string           `json:"reviewStatus"`
	CreatedBy     *string          `json:"createdBy"`
	ReviewNote    *string          `json:"reviewNote"`
	ReviewedBy    *string          `json:"reviewedBy"`
	ReviewedAt    *string          `json:"reviewedAt"`
	BBox          json.RawMessage  `json:"bbox"`
	Anchors       json.RawMessage  `json:"anchors"`
	Metrics       json.RawMessage  `json:"metrics"`
	Translations  TranslationStats `json:"translations"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

type MaterialView struct {
	ID            string           `json:"id"`
	Key           string           `json:"key"`
	OwnerID       *string          `json:"ownerId"`
	ProjectTypeID *string          `json:"projectTypeId"`
	Name          string           `json:"name"`
	Params        json.RawMessage  `json:"params"`
	ThumbnailURL  *string          `json:"thumbnailUrl"`
	IsSystem      bool             `json:"isSystem"`
	IsActive      bool             `json:"isActive"`
	Translations  TranslationStats `json:"translations"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

type EnvironmentView struct {
	ID            string           `json:"id"`
	Key           string           `json:"key"`
	Name          string           `json:"name"`
	ProjectTypeID *string          `json:"projectTypeId"`
	Config        json.RawMessage  `json:"config"`
	ThumbnailURL  *string          `json:"thumbnailUrl"`
	IsSystem      bool             `json:"isSystem"`
	IsActive      bool             `json:"isActive"`
	SortOrder     int              `json:"sortOrder"`
	Translations  TranslationStats `json:"translations"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

type LightView struct {
	ID            string           `json:"id"`
	Key           string           `json:"key"`
	Name          string           `json:"name"`
	ProjectTypeID *string          `json:"projectTypeId"`
	Kind          string           `json:"kind"`
	Config        json.RawMessage  `json:"config"`
	ThumbnailURL  *string          `json:"thumbnailUrl"`
	IsSystem      bool             `json:"isSystem"`
	IsActive      bool             `json:"isActive"`
	SortOrder     int              `json:"sortOrder"`
	Translations  TranslationStats `json:"translations"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

type Language struct {
	Code       string `json:"code"`
	NativeName string `json:"nativeName"`
	Direction  string `json:"direction"`
	IsEnabled  bool   `json:"isEnabled"`
	IsDefault  bool   `json:"isDefault"`
	SortOrder  int    `json:"sortOrder"`
	CreatedAt  string `json:"createdAt"`
	UpdatedAt  string `json:"updatedAt"`
}

// TranslationEntry 是单语言翻译编辑视图；未翻译时 Name/Description/UpdatedAt 为 null。
type TranslationEntry struct {
	Locale      string  `json:"locale"`
	NativeName  string  `json:"nativeName"`
	Direction   string  `json:"direction"`
	IsDefault   bool    `json:"isDefault"`
	IsEnabled   bool    `json:"isEnabled"`
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Translated  bool    `json:"translated"`
	UpdatedAt   *string `json:"updatedAt"`
}

type TranslationMatrix struct {
	Entity         string             `json:"entity"`
	EntityID       string             `json:"entityId"`
	DefaultLocale  string             `json:"defaultLocale"`
	Items          []TranslationEntry `json:"items"`
	MissingLocales []string           `json:"missingLocales"`
}

// TranslationEntity 用于翻译路由：实体类型 + 主表/翻译表/外键列。
type TranslationEntity struct {
	Entity           string
	Table            string
	TranslationTable string
	IDColumn         string
}

var TranslationEntities = map[string]TranslationEntity{
	"project_type": {Entity: "project_type", Table: "project_types", TranslationTable: "project_type_translations", IDColumn: "project_type_id"},
	"asset_preset": {Entity: "asset_preset", Table: "asset_presets", TranslationTable: "asset_preset_translations", IDColumn: "asset_preset_id"},
	"material":     {Entity: "material", Table: "materials", TranslationTable: "material_translations", IDColumn: "material_id"},
	"environment":  {Entity: "environment", Table: "environments", TranslationTable: "environment_translations", IDColumn: "environment_id"},
	"light":        {Entity: "light", Table: "lights", TranslationTable: "light_translations", IDColumn: "light_id"},
}

type ThumbnailJobView struct {
	ID          string  `json:"id"`
	EntityType  string  `json:"entityType"`
	EntityID    string  `json:"entityId"`
	Status      string  `json:"status"`
	Attempts    int     `json:"attempts"`
	LastError   *string `json:"lastError"`
	RequestedBy *string `json:"requestedBy"`
	CreatedAt   string  `json:"createdAt"`
	UpdatedAt   string  `json:"updatedAt"`
	CompletedAt *string `json:"completedAt"`
}

type ThumbnailCoverageItem struct {
	EntityType string `json:"entityType"`
	Total      int    `json:"total"`
	WithThumb  int    `json:"withThumb"`
	Missing    int    `json:"missing"`
	Queued     int    `json:"queued"`
	Running    int    `json:"running"`
	Failed     int    `json:"failed"`
}

type ThumbnailCoverage struct {
	Items []ThumbnailCoverageItem `json:"items"`
}

// —— 查询参数 ——

type PaginationQuery struct {
	Page  int
	Limit int
}

type ProjectTypeQuery struct {
	PaginationQuery
	Q      string
	Status string
	Locale string
}

type AssetQuery struct {
	PaginationQuery
	Q             string
	ProjectTypeID string
	Category      string
	Kind          string
	Supports      string
	FamilyKey     string
	Status        string
	ReviewStatus  string
	Locale        string
}

type MaterialQuery struct {
	PaginationQuery
	Q             string
	ProjectTypeID string
	Status        string
	Locale        string
}

type EnvironmentQuery struct {
	PaginationQuery
	Q             string
	ProjectTypeID string
	Status        string
	Locale        string
}

type LightQuery struct {
	PaginationQuery
	Q             string
	ProjectTypeID string
	Status        string
	Locale        string
}

type ThumbnailJobQuery struct {
	PaginationQuery
	Status     string
	EntityType string
}

// —— 写入请求 ——

type ProjectTypeInput struct {
	Code         string
	Name         string
	Description  *string
	Unit         string
	DisplayUnit  string
	GridSize     float64
	Config       json.RawMessage
	DefaultScene json.RawMessage
	CoverURL     *string
	IsActive     bool
	SortOrder    int
}

type ProjectTypePatch struct {
	Name            *string
	Description     *string
	DescriptionSet  bool
	Unit            *string
	DisplayUnit     *string
	GridSize        *float64
	Config          json.RawMessage
	ConfigSet       bool
	DefaultScene    json.RawMessage
	DefaultSceneSet bool
	CoverURL        *string
	CoverURLSet     bool
	IsActive        *bool
	SortOrder       *int
	FieldCount      int
}

type AssetInput struct {
	Key           string
	ProjectTypeID *string
	Category      string
	Name          string
	Kind          string
	Geometry      json.RawMessage
	MaterialID    *string
	ThumbnailURL  *string
	TriangleCount *int
	FamilyKey     *string
	VariantParams json.RawMessage
	Tags          []string
	IsActive      bool
	SortOrder     int
}

type AssetPatch struct {
	Key              *string
	ProjectTypeID    *string
	ProjectTypeIDSet bool
	Category         *string
	Name             *string
	Kind             *string
	Geometry         json.RawMessage
	GeometrySet      bool
	MaterialID       *string
	MaterialIDSet    bool
	ThumbnailURL     *string
	ThumbnailURLSet  bool
	TriangleCount    *int
	TriangleCountSet bool
	FamilyKey        *string
	FamilyKeySet     bool
	VariantParams    json.RawMessage
	VariantParamsSet bool
	Tags             []string
	TagsSet          bool
	IsActive         *bool
	SortOrder        *int
	ReviewStatus     *string
	ReviewNote       *string
	ReviewNoteSet    bool
	FieldCount       int
}

type MaterialInput struct {
	Key           string
	ProjectTypeID *string
	Name          string
	Params        json.RawMessage
	ThumbnailURL  *string
	IsActive      bool
}

type MaterialPatch struct {
	Key              *string
	ProjectTypeID    *string
	ProjectTypeIDSet bool
	Name             *string
	Params           json.RawMessage
	ParamsSet        bool
	ThumbnailURL     *string
	ThumbnailURLSet  bool
	IsActive         *bool
	FieldCount       int
}

type EnvironmentInput struct {
	Key           string
	Name          string
	ProjectTypeID *string
	Config        json.RawMessage
	ThumbnailURL  *string
	IsActive      bool
	SortOrder     int
}

type EnvironmentPatch struct {
	Key              *string
	Name             *string
	ProjectTypeID    *string
	ProjectTypeIDSet bool
	Config           json.RawMessage
	ConfigSet        bool
	ThumbnailURL     *string
	ThumbnailURLSet  bool
	IsActive         *bool
	SortOrder        *int
	FieldCount       int
}

type LightInput struct {
	Key           string
	Name          string
	ProjectTypeID *string
	Kind          string
	Config        json.RawMessage
	ThumbnailURL  *string
	IsActive      bool
	SortOrder     int
}

type LightPatch struct {
	Key              *string
	Name             *string
	ProjectTypeID    *string
	ProjectTypeIDSet bool
	Kind             *string
	Config           json.RawMessage
	ConfigSet        bool
	ThumbnailURL     *string
	ThumbnailURLSet  bool
	IsActive         *bool
	SortOrder        *int
	FieldCount       int
}

type TranslationInput struct {
	Name        string
	Description *string
}

type BatchTranslationItem struct {
	Locale      string
	Name        string
	Description *string
}

type CreateThumbnailJobsInput struct {
	EntityType string
	IDs        []string
}

type ThumbnailJobPatch struct {
	Status   string
	Error    *string
	ErrorSet bool
}

type ManifestItemError struct {
	Path    string `json:"path"`
	Message string `json:"message"`
}

type ManifestItemResult struct {
	Key    string              `json:"key"`
	Action string              `json:"action"`
	ID     string              `json:"id,omitempty"`
	Errors []ManifestItemError `json:"errors,omitempty"`
}

type ManifestSummary struct {
	Total     int `json:"total"`
	Create    int `json:"create"`
	Update    int `json:"update"`
	Unchanged int `json:"unchanged"`
	Error     int `json:"error"`
}

type ManifestImportResult struct {
	DryRun  bool                 `json:"dryRun"`
	Applied bool                 `json:"applied"`
	Summary ManifestSummary      `json:"summary"`
	Results []ManifestItemResult `json:"results"`
	Assets  []AssetPresetView    `json:"assets,omitempty"`
}
