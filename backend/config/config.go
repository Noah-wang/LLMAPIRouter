package config

import (
	"os"
	"strconv"
)

var (
	Host             = getEnv("HOST", "")
	Port             = getEnv("PORT", "8080")
	JWTSecret        = getEnv("JWT_SECRET", "claw-api-secret-change-in-production")
	DBPath           = getEnv("DB_PATH", "./data/claw.db")
	ProFrontendURL   = getEnv("PRO_FRONTEND_URL", "http://localhost:5174")
	ConsumerURL      = getEnv("CONSUMER_URL", "http://localhost:5173")
	AllowRegister    = getEnvBool("ALLOW_REGISTER", true)
	DefaultUserQuota = getEnvInt64("DEFAULT_USER_QUOTA", 1000000) // 1 USD worth
	SiteName         = getEnv("SITE_NAME", "Claw API")
)

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}

func getEnvInt64(key string, fallback int64) int64 {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil {
		return fallback
	}
	return n
}
