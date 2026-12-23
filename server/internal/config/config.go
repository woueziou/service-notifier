package config

import (
	"github.com/caarlos0/env/v11"
)

type Config struct {
	// Server
	Port         int    `env:"PORT" envDefault:"8080"`
	Host         string `env:"HOST" envDefault:"0.0.0.0"`
	ReadTimeout  int    `env:"READ_TIMEOUT_SECONDS" envDefault:"10"`
	WriteTimeout int    `env:"WRITE_TIMEOUT_SECONDS" envDefault:"30"`

	// PostgreSQL
	DatabaseURL string `env:"DATABASE_URL" envDefault:"postgres://postgres@localhost:5432/notifier?sslmode=disable"`

	// Redis — use REDIS_URL for single-connection-string config.
	// Falls back to individual REDIS_HOST/PORT/PASSWORD/DB if URL is empty.
	RedisURL string `env:"REDIS_URL" envDefault:""`
	RedisHost string `env:"REDIS_HOST" envDefault:"localhost"`
	RedisPort int    `env:"REDIS_PORT" envDefault:"6379"`
	RedisPass string `env:"REDIS_PASSWORD" envDefault:""`
	RedisDB   int    `env:"REDIS_DB" envDefault:"0"`

	// SMTP
	SMTPHost     string `env:"SMTP_HOST" envDefault:"localhost"`
	SMTPPort     int    `env:"SMTP_PORT" envDefault:"1025"`
	SMTPUser     string `env:"SMTP_USER" envDefault:""`
	SMTPPassword string `env:"SMTP_PASSWORD" envDefault:""`
	SMTPFrom     string `env:"SMTP_FROM" envDefault:"notifier@localhost"`

	// Admin email-based auth
	AdminSeedEmail string `env:"ADMIN_SEED_EMAIL" envDefault:""`

	// Worker
	WorkerCount int    `env:"WORKER_COUNT" envDefault:"5"`
	ContainerID string `env:"CONTAINER_ID" envDefault:""`

	// Migrations
	MigrationsPath string `env:"MIGRATIONS_PATH" envDefault:"migrations"`
	RunMigrations  bool   `env:"RUN_MIGRATIONS" envDefault:"true"`

	// Redis Streams
	StreamName        string `env:"REDIS_STREAM_NAME" envDefault:"email:jobs"`
	StreamConsumerGroup string `env:"REDIS_CONSUMER_GROUP" envDefault:"notifier-workers"`
	DLQStreamName     string `env:"REDIS_DLQ_STREAM" envDefault:"email:dlq"`
	MaxRetries        int    `env:"MAX_RETRIES" envDefault:"3"`

	// HMAC Auth
	HMACMasterKey string `env:"HMAC_MASTER_KEY" envDefault:""`

	// CORS
	// Comma-separated origins allowed to call the API with the session cookie,
	// e.g. "https://notifier.example.com". Empty: same origin only.
	// "*" allows any origin, without credentials.
	CORSOrigin string `env:"CORS_ORIGIN" envDefault:""`

	// Addresses (CIDR) whose X-Forwarded-For is believed, comma separated.
	// Empty: loopback and private networks.
	TrustedProxies string `env:"TRUSTED_PROXIES" envDefault:""`

	// Set to false only when the console is served over plain HTTP.
	SessionCookieSecure bool `env:"SESSION_COOKIE_SECURE" envDefault:"true"`

	// Session cookie path. Behind the gateway (https://backend.flyasky.com/notifier)
	// set it to "/notifier" so the cookie is not sent to the other services.
	SessionCookiePath string `env:"SESSION_COOKIE_PATH" envDefault:"/"`
}

func Load() (*Config, error) {
	cfg := &Config{}
	if err := env.Parse(cfg); err != nil {
		return nil, err
	}
	return cfg, nil
}
