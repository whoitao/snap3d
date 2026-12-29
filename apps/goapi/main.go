package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/config"
	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	"github.com/whoitao/snap3d/apps/goapi/internal/projects"
	"github.com/whoitao/snap3d/apps/goapi/internal/public"
	"github.com/whoitao/snap3d/apps/goapi/internal/server"
	"github.com/whoitao/snap3d/apps/goapi/internal/settings"
	"github.com/whoitao/snap3d/apps/goapi/internal/store"
)

func main() {
	if err := run(); err != nil {
		log.Printf("[snap3d-api] %v", err)
		os.Exit(1)
	}
}

func run() error {
	config.LoadDotEnv()
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("invalid environment: %w", err)
	}

	var db *store.DB
	if cfg.DatabaseURL != "" {
		ctx, cancel := context.WithTimeout(context.Background(), cfg.DatabaseConnectTimeout)
		db, err = store.Open(ctx, cfg.DatabaseURL, store.PoolOptions{
			MaxConns:        cfg.DatabaseMaxConns,
			ConnectTimeout:  cfg.DatabaseConnectTimeout,
			MaxConnIdleTime: cfg.DatabaseMaxConnIdleTime,
		})
		cancel()
		if err != nil {
			// 与 Node 一致：配置或连接异常由 /readyz 暴露，不阻止进程启动。
			log.Printf("[snap3d-api] database config error: %v", err)
			db = nil
		} else {
			defer db.Close()
		}
	}

	var pool *pgxpool.Pool
	if db != nil {
		pool = db.Pool
	}
	publicStore := public.NewPGStore(pool, time.Now)
	authStore := auth.NewPGStore(pool, time.Now)
	contentStore := content.NewPGStore(pool)
	settingsStore := settings.NewPGStore(pool, time.Now)
	projectStore := projects.NewPGStore(pool)
	storage := content.NewStorageClient(cfg.SupabaseURL, cfg.SupabaseServiceRoleKey, cfg.StorageBucket)
	storage.ModelBucket = cfg.ModelStorageBucket
	cookieDomain := auth.NormalizeCookieDomain(cfg.CookieDomain)
	router := server.NewRouter(server.Options{
		Version:             server.ServiceVersion,
		StartedAt:           time.Now(),
		DB:                  db,
		DatabaseConfigured:  cfg.DatabaseURL != "",
		AdminOrigin:         cfg.AdminOrigin,
		WebOrigin:           cfg.WebOrigin,
		PublicStore:         publicStore,
		ShowcaseStore:       publicStore,
		ModelStore:          publicStore,
		AuditStore:          publicStore,
		AuthStore:           authStore,
		ContentStore:        contentStore,
		ContentStorage:      storage,
		SettingsStore:       settingsStore,
		ProjectStore:        projectStore,
		ProjectContentStore: contentStore,
		ProjectModelStore:   projectStore,
		AssetModelStore:     projectStore,
		ProjectStorage:      storage,
		MaxProjects:         cfg.MaxProjects,
		DisableSceneV3:      !cfg.SceneV3,
		SessionSecret:       cfg.SessionSecret,
		SupabaseJWTSecret:   cfg.SupabaseJWTSecret,
		CookieDomain:        cookieDomain,
		SecureCookies:       cookieDomain != "" || cfg.NodeEnv != "development",
	})
	addr := fmt.Sprintf(":%d", cfg.Port)
	httpServer := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	signalCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serverErrors := make(chan error, 1)
	go func() {
		serverErrors <- httpServer.ListenAndServe()
	}()
	log.Printf("[snap3d-api] listening on %s", addr)

	select {
	case err := <-serverErrors:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return fmt.Errorf("server error: %w", err)
	case <-signalCtx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := httpServer.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("graceful shutdown: %w", err)
		}
		if err := <-serverErrors; err != nil && !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("server error: %w", err)
		}
		return nil
	}
}
