package public

import (
	"context"
	"encoding/json"
)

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

type LibraryQuery struct {
	ProjectTypeID string
	Category      string
	Q             string
	Locale        string
	Limit         int
	Offset        int
	Supports      []string
}

type SceneTemplateQuery struct {
	ProjectTypeID string
	Code          string
	Locale        string
}

type PublicProjectType struct {
	ID           string          `json:"id"`
	Code         string          `json:"code"`
	Name         string          `json:"name"`
	Description  *string         `json:"description"`
	Unit         string          `json:"unit"`
	DisplayUnit  string          `json:"displayUnit"`
	GridSize     float64         `json:"gridSize"`
	Config       json.RawMessage `json:"config"`
	DefaultScene json.RawMessage `json:"defaultScene"`
	CoverURL     *string         `json:"coverUrl"`
	SortOrder    int             `json:"sortOrder"`
	Locale       string          `json:"locale"`
	Translated   bool            `json:"translated"`
}

type PublicSceneTemplate struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	ProjectTypeID string          `json:"projectTypeId"`
	Name          string          `json:"name"`
	Description   *string         `json:"description"`
	Scene         json.RawMessage `json:"scene"`
	SchemaVersion int             `json:"schemaVersion"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	IsDefault     bool            `json:"isDefault"`
	SortOrder     int             `json:"sortOrder"`
	Locale        string          `json:"locale"`
	Translated    bool            `json:"translated"`
}

type PublicAsset struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	ProjectTypeID *string         `json:"projectTypeId"`
	Category      string          `json:"category"`
	Name          string          `json:"name"`
	Description   *string         `json:"description"`
	Kind          string          `json:"kind"`
	Geometry      json.RawMessage `json:"geometry"`
	MaterialID    *string         `json:"materialId"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	TriangleCount *int            `json:"triangleCount"`
	FamilyKey     *string         `json:"familyKey"`
	VariantParams json.RawMessage `json:"variantParams"`
	Tags          []string        `json:"tags"`
	SortOrder     int             `json:"sortOrder"`
	Locale        string          `json:"locale"`
	Translated    bool            `json:"translated"`
}

type PublicMaterial struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	ProjectTypeID *string         `json:"projectTypeId"`
	Name          string          `json:"name"`
	Description   *string         `json:"description"`
	Params        json.RawMessage `json:"params"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	Locale        string          `json:"locale"`
	Translated    bool            `json:"translated"`
}

type PublicEnvironment struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	Name          string          `json:"name"`
	Description   *string         `json:"description"`
	ProjectTypeID *string         `json:"projectTypeId"`
	Config        json.RawMessage `json:"config"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	SortOrder     int             `json:"sortOrder"`
	Locale        string          `json:"locale"`
	Translated    bool            `json:"translated"`
}

type PublicLight struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	Name          string          `json:"name"`
	Description   *string         `json:"description"`
	ProjectTypeID *string         `json:"projectTypeId"`
	Kind          string          `json:"kind"`
	Config        json.RawMessage `json:"config"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	SortOrder     int             `json:"sortOrder"`
	Locale        string          `json:"locale"`
	Translated    bool            `json:"translated"`
}

type PublicFeaturedProject struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Slug         string  `json:"slug"`
	FeaturedSort int     `json:"featuredSort"`
	Featured     bool    `json:"featured"`
	ThumbnailURL *string `json:"thumbnailUrl"`
}

type ShowcaseProjectType struct {
	ID          string          `json:"id"`
	Code        string          `json:"code"`
	Name        string          `json:"name"`
	Unit        string          `json:"unit"`
	DisplayUnit string          `json:"displayUnit"`
	GridSize    float64         `json:"gridSize"`
	Config      json.RawMessage `json:"config"`
}

type ShowcaseOwner struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
	Username    string `json:"username"`
}

type PublicShowcase struct {
	ID           string              `json:"id"`
	Name         string              `json:"name"`
	Description  *string             `json:"description"`
	Slug         string              `json:"slug"`
	Scene        json.RawMessage     `json:"scene"`
	ThumbnailURL *string             `json:"thumbnailUrl"`
	ProjectType  ShowcaseProjectType `json:"projectType"`
	Owner        ShowcaseOwner       `json:"owner"`
	PublishedAt  *string             `json:"publishedAt"`
	UpdatedAt    string              `json:"updatedAt"`
}

type PublicSharedShowcase struct {
	PublicShowcase
	Mode       string `json:"mode"`
	Visibility string `json:"visibility"`
	ShareToken string `json:"shareToken"`
	// AllowMultiplayer 是分享级开关的唯一公开来源；分享页据此决定是否加入房间，
	// 关闭时不发起 room-token 请求，避免先闪「正在加入」再被 403 拒绝。
	AllowMultiplayer bool `json:"allowMultiplayer"`
}

type ShareLookup struct {
	Status   string
	Showcase *PublicSharedShowcase
}

type ModelManifest struct {
	ID            string          `json:"id"`
	ProjectID     *string         `json:"projectId"`
	Scope         string          `json:"scope"`
	Name          string          `json:"name"`
	Format        string          `json:"format"`
	Path          string          `json:"path"`
	Bytes         int64           `json:"bytes"`
	TriangleCount int             `json:"triangleCount"`
	VertexCount   int             `json:"vertexCount"`
	MeshCount     int             `json:"meshCount"`
	Manifest      json.RawMessage `json:"manifest,omitempty"`
	CreatedAt     *string         `json:"createdAt"`
}

type AuditEntry struct {
	Action     string
	TargetType string
	TargetID   string
	IP         string
	UserAgent  *string
}

type ContentStore interface {
	ListLanguages(ctx context.Context) ([]Language, error)
	ListPublicProjectTypes(ctx context.Context, locale string) ([]PublicProjectType, error)
	ListPublicAssets(ctx context.Context, query LibraryQuery, locale string) ([]PublicAsset, error)
	ListPublicMaterials(ctx context.Context, query LibraryQuery, locale string) ([]PublicMaterial, error)
	ListPublicEnvironments(ctx context.Context, query LibraryQuery, locale string) ([]PublicEnvironment, error)
	ListPublicLights(ctx context.Context, query LibraryQuery, locale string) ([]PublicLight, error)
	ListPublicSceneTemplates(ctx context.Context, query SceneTemplateQuery, locale string) ([]PublicSceneTemplate, error)
	ListFeaturedPublicProjects(ctx context.Context) ([]PublicFeaturedProject, error)
	FindPublicProjectBySlug(ctx context.Context, slug, locale string) (*PublicShowcase, error)
	GetPublicShareStatus(ctx context.Context, token string) (string, error)
	FindPublicProjectByShareToken(ctx context.Context, token, locale string) (ShareLookup, error)
}

type ModelStore interface {
	FindAssetModelByID(ctx context.Context, id string) (*ModelManifest, error)
	FindProjectModelByID(ctx context.Context, id string) (*ModelManifest, error)
}

type AuditStore interface {
	WriteAudit(ctx context.Context, entry AuditEntry) error
}
