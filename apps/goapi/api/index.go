// Package handler 是 Vercel Go 运行时的函数入口。
//
// Vercel 不支持常驻进程，main.go 里的 ListenAndServe 在平台上不会生效；
// 这里把同一套 Gin 路由适配成平台的 http.Handler，并在冷启动时装配一次。
package handler

import (
	"context"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/whoitao/snap3d/apps/goapi/internal/auth"
	"github.com/whoitao/snap3d/apps/goapi/internal/config"
	"github.com/whoitao/snap3d/apps/goapi/internal/content"
	"github.com/whoitao/snap3d/apps/goapi/internal/public"
	"github.com/whoitao/snap3d/apps/goapi/internal/server"
	"github.com/whoitao/snap3d/apps/goapi/internal/store"
)

var (
	once   sync.Once
	router http.Handler
)

// Handler 由 Vercel 对每个请求调用；路由只装配一次并在实例内复用。
func Handler(w http.ResponseWriter, r *http.Request) {
	once.Do(func() { router = buildRouter() })
	router.ServeHTTP(w, r)
}

func buildRouter() http.Handler {
	cfg, err := config.Load()
	if err != nil {
		log.Printf("[snap3d-api] invalid environment: %v", err)
		return http.HandlerFunc(misconfigured)
	}

	var db *store.DB
	if cfg.DatabaseURL != "" {
		ctx, cancel := context.WithTimeout(context.Background(), cfg.DatabaseConnectTimeout)
		opened, openErr := store.Open(ctx, cfg.DatabaseURL, store.PoolOptions{
			MaxConns:        cfg.DatabaseMaxConns,
			ConnectTimeout:  cfg.DatabaseConnectTimeout,
			MaxConnIdleTime: cfg.DatabaseMaxConnIdleTime,
		})
		cancel()
		if openErr != nil {
			// 与 Node 一致：连接异常交给 /readyz 暴露，不阻止函数装配。
			log.Printf("[snap3d-api] database config error: %v", openErr)
		} else {
			db = opened
		}
	}

	var pool *pgxpool.Pool
	// 显式保持接口为 nil，避免把 (*store.DB)(nil) 装进接口后在 /readyz panic。
	var database server.Database
	if db != nil {
		pool = db.Pool
		database = db
	}

	publicStore := public.NewPGStore(pool, time.Now)
	authStore := auth.NewPGStore(pool, time.Now)
	cookieDomain := auth.NormalizeCookieDomain(cfg.CookieDomain)

	return server.NewRouter(server.Options{
		Version:            server.ServiceVersion,
		StartedAt:          time.Now(),
		DB:                 database,
		DatabaseConfigured: cfg.DatabaseURL != "",
		AdminOrigin:        cfg.AdminOrigin,
		WebOrigin:          cfg.WebOrigin,
		PublicStore:        publicStore,
		ModelStore:         publicStore,
		AuditStore:         publicStore,
		AuthStore:          authStore,
		ContentStore:       content.NewPGStore(pool),
		ContentStorage:     content.NewStorageClient(cfg.SupabaseURL, cfg.SupabaseServiceRoleKey, cfg.StorageBucket),
		SessionSecret:      cfg.SessionSecret,
		CookieDomain:       cookieDomain,
		SecureCookies:      cookieDomain != "" || cfg.NodeEnv != "development",
	})
}

func misconfigured(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusServiceUnavailable)
	_, _ = w.Write([]byte(`{"code":50000,"message":"service misconfigured","data":null,"timestamp":0}`))
}
