package projects

import (
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
)

type Storage interface {
	UploadPublicImage(category string, data []byte, contentType string, maxBytes int) (string, error)
	RemovePublicImage(path, category string) error
	UploadProjectCover(projectID string, data []byte, contentType string) (string, error)
	RemoveProjectCover(path string) error
	UploadProjectModel(projectID string, data []byte, format string) (string, error)
	UploadAssetModel(data []byte, format string) (string, error)
	RemoveModel(path string) error
}

type Options struct {
	Store           Store
	Content         ContentStore
	Models          ModelStore
	AssetModels     AssetModelStore
	AuditStore      AuditStore
	Storage         Storage
	WebMiddleware   []gin.HandlerFunc
	AdminMiddleware []gin.HandlerFunc
	MaxProjects     int
	DisableSceneV3  bool
	Now             func() time.Time
}

type Handler struct {
	store           Store
	content         ContentStore
	models          ModelStore
	assetModels     AssetModelStore
	auditStore      AuditStore
	storage         Storage
	webMiddleware   []gin.HandlerFunc
	adminMiddleware []gin.HandlerFunc
	maxProjects     int
	writeVersion    int
	now             func() time.Time
}

func NewHandler(options Options) *Handler {
	now := options.Now
	if now == nil {
		now = time.Now
	}
	maxProjects := options.MaxProjects
	if maxProjects <= 0 {
		maxProjects = 50
	}
	writeVersion := 3
	if options.DisableSceneV3 {
		writeVersion = 2
	}
	return &Handler{store: options.Store, content: options.Content, models: options.Models, assetModels: options.AssetModels, auditStore: options.AuditStore, storage: options.Storage, webMiddleware: options.WebMiddleware, adminMiddleware: options.AdminMiddleware, maxProjects: maxProjects, writeVersion: writeVersion, now: now}
}

func (h *Handler) Register(engine *gin.Engine) {
	web := engine.Group("/v1", h.webMiddleware...)
	web.GET("/projects", h.listProjects)
	web.POST("/projects", h.createProject)
	web.POST("/projects/:id/copy", h.copyProject)
	web.GET("/projects/:id", h.getProject)
	web.GET("/projects/:id/meta", h.getProjectMeta)
	web.PATCH("/projects/:id", h.saveProject)
	web.PUT("/projects/:id", h.saveProject)
	web.DELETE("/projects/:id", h.deleteProject)
	web.POST("/projects/:id/thumbnail", h.uploadThumbnail)
	web.POST("/projects/:id/publish", h.publishProject)
	web.POST("/projects/:id/unpublish", h.unpublishProject)
	web.GET("/projects/:id/shares", h.listShares)
	web.POST("/projects/:id/shares", h.createShare)
	web.PATCH("/projects/:id/shares/:shareId", h.updateShare)
	web.DELETE("/projects/:id/shares/:shareId", h.revokeShare)
	web.GET("/projects/:id/versions", h.listVersions)
	web.GET("/projects/:id/versions/:versionId", h.getVersion)
	web.POST("/projects/:id/versions/:versionId/restore", h.restoreVersion)
	web.DELETE("/projects/:id/versions/:versionId", h.deleteVersion)
	web.POST("/uploads/texture", h.uploadTexture)
	web.POST("/uploads/avatar", h.uploadAvatar)
	web.POST("/uploads/model", h.uploadModel)
	web.POST("/library/assets", h.createUserAsset)
	web.GET("/library/my-assets", h.listUserAssets)

	admin := engine.Group("/v1/admin", h.adminMiddleware...)
	admin.GET("/scene-templates", auth.RequirePermission("library:read", h.now), h.listSceneTemplates)
	admin.POST("/scene-templates", auth.RequirePermission("library:write", h.now), h.createSceneTemplate)
	admin.PATCH("/scene-templates/:id", auth.RequirePermission("library:write", h.now), h.updateSceneTemplate)
	admin.GET("/asset-models", auth.RequirePermission("library:read", h.now), h.listAssetModels)
	admin.POST("/asset-models", auth.RequirePermission("library:write", h.now), h.createAssetModel)
	admin.PATCH("/asset-models/:id", auth.RequirePermission("library:write", h.now), h.updateAssetModel)
	admin.GET("/models", auth.RequirePermission("projects:read_all", h.now), h.listAdminModels)
	admin.DELETE("/models/:id", auth.RequirePermission("projects:moderate", h.now), h.deleteAdminModel)
	admin.GET("/projects", auth.RequirePermission("projects:read_all", h.now), h.listAdminProjects)
	admin.GET("/projects/:id", auth.RequirePermission("projects:read_all", h.now), h.getAdminProject)
	admin.POST("/projects/:id/unpublish", auth.RequirePermission("projects:moderate", h.now), h.unpublishAdminProject)
	admin.PATCH("/projects/:id/featured", auth.RequirePermission("projects:moderate", h.now), h.featureAdminProject)
	admin.GET("/stats/showcase", auth.RequirePermission("projects:read_all", h.now), h.showcaseStats)
}
