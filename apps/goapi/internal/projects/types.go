package projects

import "encoding/json"

type ProjectSummary struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Description     *string `json:"description"`
	ProjectTypeID   string  `json:"projectTypeId"`
	ProjectTypeCode string  `json:"projectTypeCode"`
	ProjectTypeName string  `json:"projectTypeName"`
	Status          string  `json:"status"`
	Visibility      string  `json:"visibility"`
	ThumbnailURL    *string `json:"thumbnailUrl"`
	Revision        int     `json:"revision"`
	LastSavedAt     *string `json:"lastSavedAt"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	ShareURL        any     `json:"shareUrl,omitempty"`
}

type ProjectMeta struct {
	ProjectSummary
	OwnerID       string `json:"ownerId"`
	SchemaVersion int    `json:"schemaVersion"`
}

type Project struct {
	ProjectSummary
	OwnerID       string          `json:"ownerId"`
	SchemaVersion int             `json:"schemaVersion"`
	Scene         json.RawMessage `json:"scene"`
}

type ProjectSaveResult struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Revision    int     `json:"revision"`
	LastSavedAt *string `json:"lastSavedAt"`
	UpdatedAt   string  `json:"updatedAt"`
}

type CreateInput struct {
	Name          string
	ProjectTypeID string
	Description   *string
	Scene         json.RawMessage
}

type UpdateInput struct {
	Name             *string
	Description      *string
	DescriptionSet   bool
	Scene            json.RawMessage
	AllowSceneShrink bool
}

type ListQuery struct {
	Page, Limit   int
	Q             string
	ProjectTypeID string
	Status        string
}

type SaveResult struct {
	Project       *ProjectSaveResult
	BackupVersion *int
	Reason        string
	ExistingNodes int
	IncomingNodes int
}

type RestoreInput struct {
	ExpectedRevision int
	Scene            json.RawMessage
	SchemaVersion    int
	AuthorName       *string
}

type RestoreResult struct {
	Project *Project
	Version *VersionSummary
	Reason  string
}

type Share struct {
	ID               string  `json:"id"`
	Token            string  `json:"token"`
	Mode             string  `json:"mode"`
	URL              string  `json:"url"`
	ExpiresAt        *string `json:"expiresAt"`
	RevokedAt        *string `json:"revokedAt"`
	CreatedAt        string  `json:"createdAt"`
	AllowMultiplayer bool    `json:"allowMultiplayer"`
	MaxPlayers       int     `json:"maxPlayers"`
}

type SharePatch struct {
	AllowMultiplayer *bool
	MaxPlayers       *int
}

type VersionSummary struct {
	ID            string  `json:"id"`
	Version       int     `json:"version"`
	Label         *string `json:"label"`
	CreatedBy     *string `json:"createdBy"`
	AuthorName    *string `json:"authorName"`
	CreatedAt     string  `json:"createdAt"`
	NodeCount     int     `json:"nodeCount"`
	TriangleCount int     `json:"triangleCount"`
	ByteSize      int64   `json:"byteSize"`
	ThumbnailURL  *string `json:"thumbnailUrl"`
}

type Version struct {
	VersionSummary
	SchemaVersion int             `json:"schemaVersion"`
	Scene         json.RawMessage `json:"scene"`
}

type Usage struct {
	Count    int   `json:"count"`
	Bytes    int64 `json:"bytes"`
	MaxFiles int   `json:"maxFiles"`
	MaxBytes int64 `json:"maxBytes"`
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
	CreatedAt     *string         `json:"createdAt,omitempty"`
}

type RecordModelInput struct {
	ProjectID, OwnerID, Name, Format, Path string
	Bytes                                  int64
	TriangleCount, VertexCount, MeshCount  int
}

type ModelInfo struct {
	TriangleCount int   `json:"triangleCount"`
	Bytes         int64 `json:"bytes"`
	MeshCount     int   `json:"meshCount"`
}

type ModelCatalog struct {
	Models map[string]ModelInfo `json:"models"`
	Files  int                  `json:"files"`
	Bytes  int64                `json:"bytes"`
}

type AdminModelQuery struct {
	Page, Limit int
	Q           string
	ProjectID   string
	Format      string
	Status      string
}

type AdminModel struct {
	ID               string  `json:"id"`
	ProjectID        string  `json:"projectId"`
	ProjectName      string  `json:"projectName"`
	ProjectLocatable bool    `json:"projectLocatable"`
	OwnerID          string  `json:"ownerId"`
	OwnerEmail       string  `json:"ownerEmail"`
	Name             string  `json:"name"`
	Format           string  `json:"format"`
	Status           string  `json:"status"`
	Bytes            int64   `json:"bytes"`
	TriangleCount    int     `json:"triangleCount"`
	VertexCount      int     `json:"vertexCount"`
	MeshCount        int     `json:"meshCount"`
	StoragePath      string  `json:"storagePath"`
	CreatedAt        *string `json:"createdAt"`
}

type AssetModel struct {
	ID            string          `json:"id"`
	Key           string          `json:"key"`
	Name          string          `json:"name"`
	Format        string          `json:"format"`
	Path          string          `json:"path"`
	Bytes         int64           `json:"bytes"`
	TriangleCount int             `json:"triangleCount"`
	VertexCount   int             `json:"vertexCount"`
	MeshCount     int             `json:"meshCount"`
	Manifest      json.RawMessage `json:"manifest"`
	ThumbnailURL  *string         `json:"thumbnailUrl"`
	License       *string         `json:"license"`
	LicenseURL    *string         `json:"licenseUrl"`
	Vendor        *string         `json:"vendor"`
	IsActive      bool            `json:"isActive"`
	CreatedBy     *string         `json:"createdBy"`
	CreatedAt     string          `json:"createdAt"`
	UpdatedAt     string          `json:"updatedAt"`
}

type AssetModelQuery struct {
	Page, Limit int
	Q           string
	Format      string
	Status      string
}

type RecordAssetModelInput struct {
	Key, Name, Format, Path     string
	Bytes                       int64
	TriangleCount, VertexCount  int
	MeshCount                   int
	Manifest                    json.RawMessage
	License, LicenseURL, Vendor *string
	IsActive                    bool
	CreatedBy                   *string
}

type AssetModelPatch struct {
	Key, Name           *string
	License, LicenseURL *string
	LicenseSet          bool
	LicenseURLSet       bool
	Vendor              *string
	VendorSet           bool
	ThumbnailURL        *string
	ThumbnailURLSet     bool
	IsActive            *bool
}
