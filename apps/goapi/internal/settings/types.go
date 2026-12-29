package settings

import (
	"context"
	"time"
)

const (
	// SingletonID 站点配置固定单例行主键。
	SingletonID = "default"
	// MaxMessageLength 维护通知最大字符数（按 Unicode 字符计）。
	MaxMessageLength = 500
	// PermissionRead / PermissionWrite 复用后台设置权限。
	PermissionRead  = "settings:read"
	PermissionWrite = "settings:write"
	// AuditAction 写入 audit_logs 的动作名，与 shared AUDIT_ACTIONS 对齐。
	AuditAction = "site_settings.update"
)

// Values 维护通知对外暴露的配置字段。
type Values struct {
	MaintenanceEnabled   bool    `json:"maintenanceEnabled"`
	MaintenanceMessageZh *string `json:"maintenanceMessageZh"`
	MaintenanceMessageEn *string `json:"maintenanceMessageEn"`
}

// SiteSetting 站点配置完整视图（含后台更新信息）。
type SiteSetting struct {
	Values
	UpdatedBy *string `json:"updatedBy"`
	UpdatedAt string  `json:"updatedAt"`
}

// Store 站点配置读写接口。
type Store interface {
	Get(ctx context.Context) (*SiteSetting, error)
	Update(ctx context.Context, values Values, updatedBy string) (*SiteSetting, error)
}

func normalizeTime(value time.Time) string {
	if value.IsZero() {
		return ""
	}
	return value.UTC().Format(time.RFC3339Nano)
}
