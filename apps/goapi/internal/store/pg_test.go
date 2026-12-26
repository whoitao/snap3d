package store

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

func TestOpenConfiguresSupabaseCompatiblePool(t *testing.T) {
	db, err := Open(context.Background(), "postgres://user:pass@localhost:5432/snap3d?sslmode=disable", PoolOptions{
		MaxConns:        7,
		ConnectTimeout:  2500 * time.Millisecond,
		MaxConnIdleTime: 15 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	cfg := db.Pool.Config()
	if cfg.MaxConns != 7 || cfg.MaxConnIdleTime != 15*time.Second ||
		cfg.ConnConfig.ConnectTimeout != 2500*time.Millisecond {
		t.Fatalf("pool config = %#v", cfg)
	}
	if cfg.ConnConfig.DefaultQueryExecMode != pgx.QueryExecModeExec {
		t.Fatalf("query exec mode = %v, want Exec", cfg.ConnConfig.DefaultQueryExecMode)
	}
}

func TestOpenRejectsInvalidURL(t *testing.T) {
	if _, err := Open(context.Background(), "://invalid", PoolOptions{}); err == nil {
		t.Fatal("Open accepted an invalid database URL")
	}
}

func TestNilDatabasePingFails(t *testing.T) {
	var db *DB
	if err := db.Ping(context.Background()); err == nil {
		t.Fatal("nil database Ping returned nil")
	}
}

func TestPostgresPingIntegration(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL 未配置，跳过 PostgreSQL 集成测试")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	db, err := Open(ctx, databaseURL, PoolOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := db.Ping(ctx); err != nil {
		t.Fatalf("select 1: %v", err)
	}
}
