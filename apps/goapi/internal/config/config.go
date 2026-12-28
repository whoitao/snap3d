package config

import (
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const (
	DefaultPort        = 6037
	DefaultAdminOrigin = "http://localhost:6033"
	DefaultWebOrigin   = "http://localhost:3002"
)

type Config struct {
	Port                    int
	DatabaseURL             string
	DatabaseMaxConns        int32
	DatabaseConnectTimeout  time.Duration
	DatabaseMaxConnIdleTime time.Duration
	AdminOrigin             string
	WebOrigin               string
	SessionSecret           string
	SupabaseJWTSecret       string
	CookieDomain            string
	SupabaseURL             string
	SupabaseServiceRoleKey  string
	StorageBucket           string
	ModelStorageBucket      string
	MaxProjects             int
	SceneV3                 bool
	NodeEnv                 string
}

// LoadDotEnv 从应用目录或仓库根目录加载 .env，不覆盖进程已有环境变量。
func LoadDotEnv() {
	for _, candidate := range []string{".env", "../../.env"} {
		if _, err := os.Stat(candidate); err == nil {
			_ = godotenv.Load(candidate)
			return
		}
	}
}

func Load() (Config, error) {
	port, err := positiveInt("PORT", DefaultPort, 65535)
	if err != nil {
		return Config{}, err
	}
	adminOrigin, err := normalizeOrigin("ADMIN_ORIGIN", DefaultAdminOrigin)
	if err != nil {
		return Config{}, err
	}
	webOrigin, err := normalizeOrigin("WEB_ORIGIN", DefaultWebOrigin)
	if err != nil {
		return Config{}, err
	}
	maxConns, err := positiveInt("DB_MAX_CONNS", 3, 1<<31-1)
	if err != nil {
		return Config{}, err
	}
	connectTimeoutMS, err := positiveInt("DB_CONNECT_TIMEOUT_MS", 8000, 1<<31-1)
	if err != nil {
		return Config{}, err
	}
	idleTimeoutMS, err := positiveInt("DB_MAX_CONN_IDLE_TIME_MS", 10000, 1<<31-1)
	if err != nil {
		return Config{}, err
	}
	maxProjects, err := positiveInt("S3D_MAX_PROJECTS", 50, 1<<31-1)
	if err != nil {
		return Config{}, err
	}
	sceneV3, err := booleanEnv("SNAP3D_FEATURE_SCENE_V3", true)
	if err != nil {
		return Config{}, err
	}

	return Config{
		Port:                    port,
		DatabaseURL:             strings.TrimSpace(os.Getenv("DATABASE_URL")),
		DatabaseMaxConns:        int32(maxConns),
		DatabaseConnectTimeout:  time.Duration(connectTimeoutMS) * time.Millisecond,
		DatabaseMaxConnIdleTime: time.Duration(idleTimeoutMS) * time.Millisecond,
		AdminOrigin:             adminOrigin,
		WebOrigin:               webOrigin,
		SessionSecret:           strings.TrimSpace(os.Getenv("SESSION_SECRET")),
		SupabaseJWTSecret:       strings.TrimSpace(os.Getenv("SUPABASE_JWT_SECRET")),
		CookieDomain:            strings.TrimSpace(os.Getenv("COOKIE_DOMAIN")),
		SupabaseURL:             strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/"),
		SupabaseServiceRoleKey:  strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		StorageBucket:           storageBucket(),
		ModelStorageBucket:      strings.TrimSpace(os.Getenv("MODEL_STORAGE_BUCKET")),
		MaxProjects:             maxProjects,
		SceneV3:                 sceneV3,
		NodeEnv:                 strings.TrimSpace(os.Getenv("NODE_ENV")),
	}, nil
}

func storageBucket() string {
	bucket := strings.TrimSpace(os.Getenv("STORAGE_BUCKET"))
	if bucket == "" {
		return "snap3d"
	}
	return bucket
}

func positiveInt(name string, fallback, maximum int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 || value > maximum {
		return 0, fmt.Errorf("%s: must be an integer between 1 and %d", name, maximum)
	}
	return value, nil
}

func booleanEnv(name string, fallback bool) (bool, error) {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(name)))
	if raw == "" {
		return fallback, nil
	}
	switch raw {
	case "1", "true", "on", "yes":
		return true, nil
	case "0", "false", "off", "no":
		return false, nil
	default:
		return false, fmt.Errorf("%s: must be true/false, 1/0, on/off or yes/no", name)
	}
}

func normalizeOrigin(name, fallback string) (string, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		raw = fallback
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", fmt.Errorf("%s: must be a valid URL", name)
	}
	return strings.TrimRight(raw, "/"), nil
}
