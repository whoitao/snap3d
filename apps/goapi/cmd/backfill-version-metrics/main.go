package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/whoitao/snap3d/apps/goapi/internal/config"
	domain "github.com/whoitao/snap3d/apps/goapi/internal/scene"
	"github.com/whoitao/snap3d/apps/goapi/internal/store"
)

// 一次性回填 project_versions 的场景指标；默认 dry-run，传 --apply 才写库。
func main() {
	apply := flag.Bool("apply", false, "write computed metrics back to project_versions")
	flag.Parse()

	config.LoadDotEnv()
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	if cfg.DatabaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := store.Open(ctx, cfg.DatabaseURL, store.PoolOptions{MaxConns: 1, ConnectTimeout: cfg.DatabaseConnectTimeout})
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	rows, err := db.Pool.Query(ctx, `select id::text, scene from project_versions order by created_at`)
	if err != nil {
		log.Fatal(err)
	}
	type item struct {
		id               string
		nodes, triangles int
		bytes            int64
		raw              json.RawMessage
	}
	items := make([]item, 0)
	for rows.Next() {
		var id string
		var raw json.RawMessage
		if err := rows.Scan(&id, &raw); err != nil {
			log.Fatal(err)
		}
		if len(raw) == 0 || string(raw) == "null" {
			raw = json.RawMessage(`{}`)
		}
		budget := domain.ComputeBudget(raw, domain.BudgetLimits{})
		bytes := int64(len(raw))
		if budget.Totals.Bytes != nil {
			bytes = int64(*budget.Totals.Bytes)
		}
		items = append(items, item{id: id, nodes: budget.Totals.Nodes, triangles: budget.Totals.Triangles, bytes: bytes})
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		log.Fatal(err)
	}

	updated := 0
	for _, it := range items {
		fmt.Printf("%s nodes=%d triangles=%d bytes=%d\n", it.id, it.nodes, it.triangles, it.bytes)
		if !*apply {
			continue
		}
		if _, err := db.Pool.Exec(ctx, `update project_versions set node_count = $2, triangle_count = $3, byte_size = $4 where id::text = $1`, it.id, it.nodes, it.triangles, it.bytes); err != nil {
			log.Fatal(err)
		}
		updated++
	}
	fmt.Printf("rows=%d applied=%v updated=%d\n", len(items), *apply, updated)
	if !*apply {
		os.Exit(0)
	}
}
