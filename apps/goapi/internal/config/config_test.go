package config

import (
	"testing"
	"time"
)

var environmentNames = []string{
	"PORT",
	"DATABASE_URL",
	"DB_MAX_CONNS",
	"DB_CONNECT_TIMEOUT_MS",
	"DB_MAX_CONN_IDLE_TIME_MS",
	"ADMIN_ORIGIN",
	"WEB_ORIGIN",
	"SESSION_SECRET",
	"SUPABASE_JWT_SECRET",
	"COOKIE_DOMAIN",
	"NODE_ENV",
}

func clearEnvironment(t *testing.T) {
	t.Helper()
	for _, name := range environmentNames {
		t.Setenv(name, "")
	}
}

func TestLoadDefaults(t *testing.T) {
	clearEnvironment(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 6037 || cfg.AdminOrigin != DefaultAdminOrigin || cfg.WebOrigin != DefaultWebOrigin {
		t.Fatalf("HTTP defaults = %#v", cfg)
	}
	if cfg.DatabaseURL != "" || cfg.DatabaseMaxConns != 3 ||
		cfg.DatabaseConnectTimeout != 8*time.Second || cfg.DatabaseMaxConnIdleTime != 10*time.Second {
		t.Fatalf("database defaults = %#v", cfg)
	}
	if cfg.SessionSecret != "" || cfg.CookieDomain != "" || cfg.NodeEnv != "" {
		t.Fatalf("session defaults = %#v", cfg)
	}
}

func TestLoadOverrides(t *testing.T) {
	clearEnvironment(t)
	t.Setenv("PORT", "7037")
	t.Setenv("DATABASE_URL", " postgres://localhost/snap3d ")
	t.Setenv("DB_MAX_CONNS", "7")
	t.Setenv("DB_CONNECT_TIMEOUT_MS", "2500")
	t.Setenv("DB_MAX_CONN_IDLE_TIME_MS", "15000")
	t.Setenv("ADMIN_ORIGIN", "https://admin.example.com///")
	t.Setenv("WEB_ORIGIN", "https://web.example.com/")
	t.Setenv("SESSION_SECRET", "  contract-secret  ")
	t.Setenv("SUPABASE_JWT_SECRET", "  realtime-jwt-secret  ")
	t.Setenv("COOKIE_DOMAIN", " .snap3d.example.com ")
	t.Setenv("NODE_ENV", "production")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 7037 || cfg.DatabaseURL != "postgres://localhost/snap3d" ||
		cfg.DatabaseMaxConns != 7 || cfg.DatabaseConnectTimeout != 2500*time.Millisecond ||
		cfg.DatabaseMaxConnIdleTime != 15*time.Second {
		t.Fatalf("database overrides = %#v", cfg)
	}
	if cfg.AdminOrigin != "https://admin.example.com" || cfg.WebOrigin != "https://web.example.com" {
		t.Fatalf("origin overrides = %#v", cfg)
	}
	if cfg.SessionSecret != "contract-secret" || cfg.SupabaseJWTSecret != "realtime-jwt-secret" || cfg.CookieDomain != ".snap3d.example.com" || cfg.NodeEnv != "production" {
		t.Fatalf("session overrides = %#v", cfg)
	}
}

func TestLoadRejectsInvalidValues(t *testing.T) {
	for _, testCase := range []struct{ name, value string }{
		{name: "PORT", value: "0"},
		{name: "PORT", value: "65536"},
		{name: "PORT", value: "abc"},
		{name: "DB_MAX_CONNS", value: "-1"},
		{name: "DB_CONNECT_TIMEOUT_MS", value: "0"},
		{name: "DB_MAX_CONN_IDLE_TIME_MS", value: "1.5"},
		{name: "ADMIN_ORIGIN", value: "not-a-url"},
		{name: "WEB_ORIGIN", value: "not-a-url"},
	} {
		t.Run(testCase.name+"="+testCase.value, func(t *testing.T) {
			clearEnvironment(t)
			t.Setenv(testCase.name, testCase.value)
			if _, err := Load(); err == nil {
				t.Fatalf("Load accepted %s=%q", testCase.name, testCase.value)
			}
		})
	}
}
