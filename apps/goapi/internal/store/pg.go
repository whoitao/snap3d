package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// DB 包装 pgxpool；NewWithConfig 不主动连接，数据库状态由 /readyz 探测。
type DB struct {
	Pool *pgxpool.Pool
}

type PoolOptions struct {
	MaxConns        int32
	ConnectTimeout  time.Duration
	MaxConnIdleTime time.Duration
}

func Open(ctx context.Context, databaseURL string, options PoolOptions) (*DB, error) {
	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	if options.MaxConns == 0 {
		options.MaxConns = 3
	}
	if options.ConnectTimeout == 0 {
		options.ConnectTimeout = 8 * time.Second
	}
	if options.MaxConnIdleTime == 0 {
		options.MaxConnIdleTime = 10 * time.Second
	}

	poolConfig.MaxConns = options.MaxConns
	poolConfig.ConnConfig.ConnectTimeout = options.ConnectTimeout
	poolConfig.MaxConnIdleTime = options.MaxConnIdleTime
	// Supabase 6543 事务池不能跨连接复用命名 prepared statement。
	poolConfig.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, err
	}
	return &DB{Pool: pool}, nil
}

func (d *DB) Ping(ctx context.Context) error {
	if d == nil || d.Pool == nil {
		return errors.New("database is not configured")
	}
	var value int
	return d.Pool.QueryRow(ctx, "select 1").Scan(&value)
}

func (d *DB) Close() {
	if d != nil && d.Pool != nil {
		d.Pool.Close()
	}
}
