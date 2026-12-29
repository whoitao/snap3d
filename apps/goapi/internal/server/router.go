package server

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/config"
	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	"github.com/whoitao/snap3d/apps/goapi/internal/projects"
	"github.com/whoitao/snap3d/apps/goapi/internal/public"
	"github.com/whoitao/snap3d/apps/goapi/internal/response"
	"github.com/whoitao/snap3d/apps/goapi/internal/server/middleware"
	"github.com/whoitao/snap3d/apps/goapi/internal/settings"
	"github.com/whoitao/snap3d/apps/goapi/internal/showcase"
)

const (
	ServiceName    = "snap3d-api"
	ServiceVersion = "0.1.0"
)

type Database interface {
	Ping(ctx context.Context) error
}

type Options struct {
	Version             string
	StartedAt           time.Time
	Now                 func() time.Time
	DB                  Database
	DatabaseConfigured  bool
	ReadyTimeout        time.Duration
	AdminOrigin         string
	WebOrigin           string
	PublicStore         public.ContentStore
	ShowcaseStore       showcase.Store
	ModelStore          public.ModelStore
	AuditStore          public.AuditStore
	AuthStore           auth.Store
	ContentStore        content.Store
	ContentStorage      *content.StorageClient
	SettingsStore       settings.Store
	ProjectStore        projects.Store
	ProjectContentStore projects.ContentStore
	ProjectModelStore   projects.ModelStore
	AssetModelStore     projects.AssetModelStore
	ProjectStorage      projects.Storage
	MaxProjects         int
	DisableSceneV3      bool
	SessionSecret       string
	SupabaseJWTSecret   string
	CookieDomain        string
	SecureCookies       bool
}

type healthData struct {
	Status        string `json:"status"`
	Service       string `json:"service"`
	Version       string `json:"version"`
	UptimeSeconds int64  `json:"uptimeSeconds"`
}

type readyData struct {
	healthData
	Database string `json:"database"`
}

type appMeta struct {
	Name string `json:"name"`
	Port int    `json:"port"`
}

type metaData struct {
	Service  string    `json:"service"`
	Version  string    `json:"version"`
	Apps     []appMeta `json:"apps"`
	Packages []string  `json:"packages"`
}

// NewRouter 是 P1 唯一路由注册入口；业务路由在后续阶段挂载。
func NewRouter(options Options) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	if options.Version == "" {
		options.Version = ServiceVersion
	}
	if options.Now == nil {
		options.Now = time.Now
	}
	if options.StartedAt.IsZero() {
		options.StartedAt = options.Now()
	}
	if options.AdminOrigin == "" {
		options.AdminOrigin = config.DefaultAdminOrigin
	}
	if options.WebOrigin == "" {
		options.WebOrigin = config.DefaultWebOrigin
	}
	if options.ReadyTimeout == 0 {
		options.ReadyTimeout = 3 * time.Second
	}

	router := gin.New()
	router.RedirectTrailingSlash = false
	router.HandleMethodNotAllowed = false
	router.Use(
		middleware.Recovery(options.Now),
		middleware.RequestID(),
		middleware.SuppressHeadBody(),
	)

	readHealth := func() healthData {
		return healthData{
			Status:        "ok",
			Service:       ServiceName,
			Version:       options.Version,
			UptimeSeconds: int64(options.Now().Sub(options.StartedAt) / time.Second),
		}
	}
	healthHandler := func(c *gin.Context) {
		c.JSON(http.StatusOK, response.OKAt(readHealth(), options.Now()))
	}
	for _, path := range []string{"/health", "/healthz"} {
		router.GET(path, healthHandler)
		router.HEAD(path, healthHandler)
	}

	readyHandler := func(c *gin.Context) {
		if !options.DatabaseConfigured {
			c.JSON(http.StatusOK, response.OKAt(readyData{
				healthData: readHealth(),
				Database:   "not_configured",
			}, options.Now()))
			return
		}

		if options.DB != nil {
			ctx, cancel := context.WithTimeout(c.Request.Context(), options.ReadyTimeout)
			defer cancel()
			if err := options.DB.Ping(ctx); err == nil {
				c.JSON(http.StatusOK, response.OKAt(readyData{
					healthData: readHealth(),
					Database:   "ok",
				}, options.Now()))
				return
			}
		}

		c.JSON(http.StatusServiceUnavailable, response.LocalizedFailAt(
			response.CodeInternalError,
			c.GetHeader("Accept-Language"),
			nil,
			options.Now(),
		))
	}
	router.GET("/readyz", readyHandler)
	router.HEAD("/readyz", readyHandler)

	router.Use(middleware.CORS([]string{options.AdminOrigin, options.WebOrigin}))
	router.Use(middleware.SecurityHeaders())
	router.Use(middleware.DecompressRequest(options.Now))

	metaHandler := func(c *gin.Context) {
		c.JSON(http.StatusOK, response.OKAt(metaData{
			Service: ServiceName,
			Version: options.Version,
			Apps: []appMeta{
				{Name: "admin", Port: 3000},
				{Name: "api", Port: 6037},
				{Name: "web", Port: 3002},
			},
			Packages: []string{"config", "db", "shared", "ui"},
		}, options.Now()))
	}
	router.GET("/v1/meta", metaHandler)
	router.HEAD("/v1/meta", metaHandler)

	public.NewHandler(options.PublicStore, options.ModelStore, options.AuditStore, options.Now).Register(router)

	authHandler := auth.NewHandler(options.AuthStore, auth.Options{
		SessionSecret: options.SessionSecret,
		CookieDomain:  options.CookieDomain,
		SecureCookies: options.SecureCookies,
		AdminOrigin:   options.AdminOrigin,
		WebOrigin:     options.WebOrigin,
		Now:           options.Now,
	})
	authHandler.Register(router)

	settings.NewHandler(settings.Options{
		Store:           options.SettingsStore,
		AuditStore:      options.AuthStore,
		Now:             options.Now,
		AdminMiddleware: authHandler.AdminMiddleware(),
	}).Register(router)

	showcase.NewHandler(showcase.Options{
		Store:     options.ShowcaseStore,
		JWTSecret: options.SupabaseJWTSecret,
		Now:       options.Now,
		ResolveUser: func(c *gin.Context) *showcase.User {
			user := authHandler.OptionalWebUser(c)
			if user == nil {
				return nil
			}
			return &showcase.User{ID: user.ID, DisplayName: user.DisplayName, AvatarURL: user.AvatarURL}
		},
	}).Register(router)

	content.NewHandler(content.Options{
		Store:           options.ContentStore,
		AuditStore:      options.AuthStore,
		Storage:         options.ContentStorage,
		Now:             options.Now,
		AdminMiddleware: authHandler.AdminMiddleware(),
	}).Register(router)

	projects.NewHandler(projects.Options{
		Store:           options.ProjectStore,
		Content:         options.ProjectContentStore,
		Models:          options.ProjectModelStore,
		AssetModels:     options.AssetModelStore,
		AuditStore:      options.AuthStore,
		Storage:         options.ProjectStorage,
		WebMiddleware:   authHandler.WebMiddleware(),
		AdminMiddleware: authHandler.AdminMiddleware(),
		MaxProjects:     options.MaxProjects,
		DisableSceneV3:  options.DisableSceneV3,
		Now:             options.Now,
	}).Register(router)

	router.NoRoute(func(c *gin.Context) {
		c.JSON(http.StatusNotFound, response.LocalizedFailAt(
			response.CodeNotFound,
			c.GetHeader("Accept-Language"),
			nil,
			options.Now(),
		))
	})
	return router
}
