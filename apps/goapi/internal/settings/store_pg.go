package settings

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errStoreUnavailable = errors.New("site settings store is not configured")

type PGStore struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

func NewPGStore(pool *pgxpool.Pool, now func() time.Time) *PGStore {
	if now == nil {
		now = time.Now
	}
	return &PGStore{pool: pool, now: now}
}

func (s *PGStore) Get(ctx context.Context) (*SiteSetting, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	var item SiteSetting
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		select maintenance_enabled, maintenance_message_zh, maintenance_message_en, updated_by, updated_at
		from site_settings
		where id = $1
	`, SingletonID).Scan(
		&item.MaintenanceEnabled,
		&item.MaintenanceMessageZh,
		&item.MaintenanceMessageEn,
		&item.UpdatedBy,
		&updatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return &SiteSetting{}, nil
	}
	if err != nil {
		return nil, err
	}
	item.UpdatedAt = normalizeTime(updatedAt)
	return &item, nil
}

func (s *PGStore) Update(ctx context.Context, values Values, updatedBy string) (*SiteSetting, error) {
	if s.pool == nil {
		return nil, errStoreUnavailable
	}
	var actor any
	if trimmed := strings.TrimSpace(updatedBy); trimmed != "" {
		actor = trimmed
	}
	now := s.now().UTC()
	var item SiteSetting
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		insert into site_settings (
			id, maintenance_enabled, maintenance_message_zh, maintenance_message_en, updated_by, updated_at
		)
		values ($1, $2, $3, $4, $5, $6)
		on conflict (id) do update set
			maintenance_enabled = excluded.maintenance_enabled,
			maintenance_message_zh = excluded.maintenance_message_zh,
			maintenance_message_en = excluded.maintenance_message_en,
			updated_by = excluded.updated_by,
			updated_at = excluded.updated_at
		returning maintenance_enabled, maintenance_message_zh, maintenance_message_en, updated_by, updated_at
	`, SingletonID, values.MaintenanceEnabled, values.MaintenanceMessageZh, values.MaintenanceMessageEn, actor, now).Scan(
		&item.MaintenanceEnabled,
		&item.MaintenanceMessageZh,
		&item.MaintenanceMessageEn,
		&item.UpdatedBy,
		&updatedAt,
	)
	if err != nil {
		return nil, err
	}
	item.UpdatedAt = normalizeTime(updatedAt)
	return &item, nil
}
