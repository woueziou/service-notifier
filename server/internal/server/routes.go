package server

import (
	"fmt"
	"net/http"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/go-fuego/fuego"
	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
	"woueziou/notifier/internal/engine"
	"woueziou/notifier/internal/handler"
	"woueziou/notifier/internal/model"
	"woueziou/notifier/internal/repository"
	"woueziou/notifier/internal/service"
)

// ConfigAdapter bridges config values between main.go and the server setup.
type ConfigAdapter struct {
	StreamName     string
	DLQStream      string
	MaxRetries     int
	SenderDomain   string
	SecretProvider repository.HMACSecretProvider
	SMTPEngine     *engine.SMTPEngine
	SMTPFrom       string
	CORSOrigin     string
	CookieSecure   bool
	TrustedProxies string
	CookiePath     string
	Port           int
}

// NewFuegoServer creates a fully-wired fuego server with all modules, middleware, and routes.
func NewFuegoServer(db *gorm.DB, rdb *redis.Client, cfg *ConfigAdapter) *fuego.Server {
	// --- Repos ---
	consumerRepo := repository.NewConsumerRepo(db)
	jobRepo := repository.NewJobRepo(db)
	auditRepo := repository.NewAuditRepo(db)

	// --- Services ---
	consumerSvc := service.NewConsumerService(consumerRepo, cfg.SecretProvider)
	dispatchSvc := service.NewDispatchService(jobRepo, rdb, cfg.StreamName, cfg.DLQStream, cfg.MaxRetries, cfg.SenderDomain)
	rateLimiter := service.NewRateLimiter(rdb)
	setTrustedProxies(cfg.TrustedProxies)

	// --- Fuego server (global CORS middleware wrapped outside mux for preflight) ---
	s := fuego.NewServer(
		fuego.WithAddr(fmt.Sprintf(":%d", cfg.Port)),
		fuego.WithGlobalMiddlewares(CORSMiddleware(cfg.CORSOrigin)),
	)

	// Replace default Stoplight Elements with Scalar API docs UI
	s.OpenAPI.Config.UIHandler = func(specURL string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write([]byte(scalarHTML(specURL)))
		})
	}

	// --- Route-level middleware (applied per-route, runs after method routing) ---
	fuego.Use(s, RequestIDMiddleware)
	fuego.Use(s, RealIPMiddleware)
	fuego.Use(s, LoggerMiddleware)
	fuego.Use(s, RecoveryMiddleware)

	// --- OpenAPI info ---
	s.OpenAPI.Description().Info.Title = "Notifier API"
	s.OpenAPI.Description().Info.Version = "1.0"
	s.OpenAPI.Description().Info.Description = "A standalone email dispatch service — single source of truth for email notifications."
	s.OpenAPI.Description().Info.Contact = &openapi3.Contact{Name: "Notifier Team"}
	s.OpenAPI.Description().Info.License = &openapi3.License{Name: "Proprietary"}
	s.OpenAPI.Description().Servers = append(s.OpenAPI.Description().Servers, &openapi3.Server{
		URL: "http://localhost:8080",
	})
	s.OpenAPI.Description().Components.SecuritySchemes = openapi3.SecuritySchemes{
		"BearerAuth": &openapi3.SecuritySchemeRef{
			Value: &openapi3.SecurityScheme{
				Type:   "http",
				Scheme: "bearer",
			},
		},
	}

	// --- Modules ---

	// Health (no auth)
	healthModule := handler.NewHealthModule(db, rdb)
	healthModule.Register(s)

	// Dispatch v1 (consumer auth + rate-limit + IP rate-limit + audit)
	dispatchAuth := []func(http.Handler) http.Handler{
		BodySizeLimitMiddleware(10 << 20),
		IPRateLimitMiddleware(rateLimiter, 120),
		AuthMiddleware(consumerRepo, cfg.SecretProvider),
		RateLimitMiddleware(rateLimiter, 60),
		AuditMiddleware(auditRepo),
	}
	dispatchModule := handler.NewDispatchModule(dispatchSvc)
	dispatchModule.Register(s, dispatchAuth...)

	// Auth (email-based login with magic codes)
	authModule := handler.NewAuthModule(repository.NewAdminUserRepo(db), rdb, cfg.SMTPEngine, cfg.SMTPFrom, cfg.CookiePath, cfg.CookieSecure)
	authModule.Register(s, ipRateLimit(rateLimiter, "auth-ip:", 20))

	// Admin routes: session required, write operations require admin+
	adminAuth := []func(http.Handler) http.Handler{
		handler.SessionAuthMiddleware(rdb, repository.NewAdminUserRepo(db)),
		handler.RequireRoleForWrite(model.RoleAdmin),
	}
	consumerModule := handler.NewConsumerModule(consumerSvc, cfg.SenderDomain)
	consumerModule.Register(s, adminAuth...)

	abuse := service.DefaultAbuseConfig()
	adminModule := handler.NewAdminModule(rdb, cfg.DLQStream, cfg.StreamName, jobRepo, consumerRepo, auditRepo, dispatchSvc, handler.Config{
		SenderDomain:         cfg.SenderDomain,
		RateLimitPerConsumer: 60,
		RateLimitPerIP:       120,
		MaxRetries:           cfg.MaxRetries,
		MaxBounceRate:        abuse.MaxBounceRate,
		MinJobsForBounce:     abuse.MinJobsForBounce,
	})
	adminModule.Register(s, adminAuth...)

	statsModule := handler.NewStatsModule(consumerRepo, jobRepo, rateLimiter)
	statsModule.Register(s, adminAuth...)

	return s
}

// scalarHTML returns a minimal HTML page that renders the Scalar API docs UI from CDN.
func scalarHTML(specURL string) string {
	return `<!doctype html>
<html>
  <head>
    <title>Notifier API</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <script
      id="api-reference"
      data-url="` + specURL + `"
    ></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`
}
