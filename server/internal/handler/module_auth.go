package handler

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"strings"
	"time"

	"woueziou/notifier/internal/engine"
	"woueziou/notifier/internal/model"
	"woueziou/notifier/internal/repository"

	"github.com/go-fuego/fuego"
	"github.com/redis/go-redis/v9"
)

// --- Context keys ---

type ctxAdminKey string

const AdminUserContextKey ctxAdminKey = "admin_user"

// --- Redis keys & TTLs ---

const (
	loginCodePrefix   = "admin:logincode:"
	sessionPrefix     = "admin:session:"
	loginCodeTTL      = 15 * time.Minute
	loginTriesPrefix  = "admin:logintries:"
	loginAskedPrefix  = "admin:loginasked:"
	challengeCookie   = "login_challenge"
	maxCodeTries      = 5  // wrong codes before that browser's code is cancelled
	maxCodeRequests   = 5  // codes per address and client per loginCodeTTL
	maxCodesPerEmail  = 20 // codes per address per loginCodeTTL, all clients
	defaultSessionTTL = 8 * time.Hour
)

// --- Types ---

type SessionData struct {
	UserID    string          `json:"user_id"`
	Email     string          `json:"email"`
	Role      model.AdminRole `json:"role"`
	CreatedAt time.Time       `json:"created_at"`
}

type pendingLogin struct {
	Email string `json:"email"`
	Code  string `json:"code"`
}

// clientAddress is the address set by the real-IP middleware, without port.
func clientAddress(r *http.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// --- Auth Module ---

type AuthModule struct {
	adminRepo *repository.AdminUserRepo
	rdb       *redis.Client
	smtp      *engine.SMTPEngine
	fromEmail string
	// cookiePath scopes the session cookie (e.g. "/notifier" behind the gateway,
	// so it is not sent to the other services of the same domain).
	cookiePath   string
	cookieSecure bool
}

func NewAuthModule(adminRepo *repository.AdminUserRepo, rdb *redis.Client, smtp *engine.SMTPEngine, fromEmail, cookiePath string, cookieSecure bool) *AuthModule {
	if cookiePath == "" {
		cookiePath = "/"
	}
	return &AuthModule{
		adminRepo:    adminRepo,
		rdb:          rdb,
		smtp:         smtp,
		fromEmail:    fromEmail,
		cookiePath:   cookiePath,
		cookieSecure: cookieSecure,
	}
}

// sessionCookie builds the session cookie; set and cleared with the same path,
// otherwise the browser keeps the old one on logout.
func (m *AuthModule) sessionCookie(value string, maxAge int) *http.Cookie {
	return m.cookie("session", value, maxAge)
}

func (m *AuthModule) cookie(name, value string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     name,
		Value:    value,
		Path:     m.cookiePath,
		HttpOnly: true,
		Secure:   m.cookieSecure,
		SameSite: http.SameSiteStrictMode,
		MaxAge:   maxAge,
	}
}

// Register adds the routes; public wraps the two unauthenticated login routes.
func (m *AuthModule) Register(s *fuego.Server, public ...func(http.Handler) http.Handler) {
	limits := make([]fuego.RouteOption, len(public))
	for i, mw := range public {
		limits[i] = fuego.OptionMiddleware(mw)
	}
	fuego.Post(s, "/auth/request-login", m.requestLogin, limits...)
	fuego.Post(s, "/auth/verify-login", m.verifyLogin, limits...)
	fuego.Post(s, "/auth/logout", m.logout)
	fuego.Get(s, "/auth/me", m.me, fuego.OptionMiddleware(SessionAuthMiddleware(m.rdb, m.adminRepo)))
	fuego.Get(s, "/auth/admin-users", m.listAdminUsers, fuego.OptionMiddleware(SessionAuthMiddleware(m.rdb, m.adminRepo)), fuego.OptionMiddleware(RequireRole(model.RoleAdmin)))
	fuego.Post(s, "/auth/admin-users", m.addAdminUser, fuego.OptionMiddleware(SessionAuthMiddleware(m.rdb, m.adminRepo)), fuego.OptionMiddleware(RequireRole(model.RoleAdmin)))
	fuego.Delete(s, "/auth/admin-users/{id}", m.deleteAdminUser, fuego.OptionMiddleware(SessionAuthMiddleware(m.rdb, m.adminRepo)), fuego.OptionMiddleware(RequireRole(model.RoleSuperAdmin)))
}

// --- Request/Response types ---

type requestLoginBody struct {
	Email string `json:"email" validate:"required,email"`
}

type verifyLoginBody struct {
	Email string `json:"email" validate:"required,email"`
	Code  string `json:"code" validate:"required"`
}

type loginResponse struct {
	Email string `json:"email"`
}

type meResponse struct {
	Email     string          `json:"email"`
	Role      model.AdminRole `json:"role"`
	CreatedAt time.Time       `json:"created_at"`
}

type adminUserResponse struct {
	ID        string          `json:"id"`
	Email     string          `json:"email"`
	Role      model.AdminRole `json:"role"`
	CreatedAt time.Time       `json:"created_at"`
}

type addAdminUserBody struct {
	Email string          `json:"email" validate:"required,email"`
	Role  model.AdminRole `json:"role" validate:"required"`
}

// --- Handlers ---

func (m *AuthModule) requestLogin(c fuego.ContextWithBody[requestLoginBody]) (any, error) {
	req, err := c.Body()
	if err != nil {
		return nil, fuego.BadRequestError{Title: "invalid request body", Detail: err.Error()}
	}

	// Counted for every address, known or not, so the answer reveals nothing.
	// The tight limit is per client: a stranger cannot use up someone else's.
	who := strings.ToLower(strings.TrimSpace(req.Email))
	sent := map[string]string{"status": "check_your_email"}
	mine, err := m.countWithin(c.Context(), loginAskedPrefix+who+"|"+clientAddress(c.Request()))
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to store code"}
	}
	if mine > maxCodeRequests {
		return sent, nil
	}
	all, err := m.countWithin(c.Context(), loginAskedPrefix+who)
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to store code"}
	}
	if all > maxCodesPerEmail {
		slog.Warn("login code limit reached for an address", "email", who)
		return sent, nil
	}

	// The code only works in the browser holding this challenge.
	challenge, err := generateSessionID()
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to generate code"}
	}
	http.SetCookie(c.Response(), m.cookie(challengeCookie, challenge, int(loginCodeTTL.Seconds())))

	// Look up the email — always respond 200 to avoid leaking which emails are registered
	user, _ := m.adminRepo.FindByEmail(c.Context(), req.Email)
	if user == nil {
		// Silently succeed to prevent email enumeration
		return sent, nil
	}

	// Generate an 8-digit code
	code, err := generateLoginCode()
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to generate code"}
	}

	stored, err := json.Marshal(pendingLogin{Email: who, Code: code})
	if err == nil {
		err = m.rdb.Set(c.Context(), loginCodePrefix+challenge, stored, loginCodeTTL).Err()
	}
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to store code"}
	}

	// Send email
	msg := m.loginMessage(user, code)

	// Sent in the background: neither the delay nor a failure tells a caller
	// whether the address belongs to an account.
	ctx := context.WithoutCancel(c.Context())
	go func() {
		if err := m.smtp.Send(ctx, msg); err != nil {
			slog.Error("failed to send login email", "error", err)
		}
	}()

	return map[string]string{"status": "check_your_email"}, nil
}

// loginMessage is addressed to the account, never to what the caller typed:
// a case-insensitive match can fold look-alike letters into another mailbox.
func (m *AuthModule) loginMessage(user *model.AdminUser, code string) *engine.EmailMessage {
	return &engine.EmailMessage{
		From:    m.fromEmail,
		To:      []string{user.Email},
		Subject: "Your Notifier Admin Login Code",
		Body:    fmt.Sprintf(loginCodeEmailHTML, code, int(loginCodeTTL.Minutes())),
	}
}

// countWithin increments a counter that expires loginCodeTTL after its first use.
func (m *AuthModule) countWithin(ctx context.Context, key string) (int64, error) {
	pipe := m.rdb.TxPipeline()
	pipe.SetNX(ctx, key, 0, loginCodeTTL)
	n := pipe.Incr(ctx, key)
	if _, err := pipe.Exec(ctx); err != nil {
		return 0, err
	}
	return n.Val(), nil
}

func (m *AuthModule) verifyLogin(c fuego.ContextWithBody[verifyLoginBody]) (any, error) {
	req, err := c.Body()
	if err != nil {
		return nil, fuego.BadRequestError{Title: "invalid request body", Detail: err.Error()}
	}

	who := strings.ToLower(strings.TrimSpace(req.Email))
	denied := fuego.UnauthorizedError{Title: "invalid or expired code"}
	cookie, err := c.Request().Cookie(challengeCookie)
	if err != nil || cookie.Value == "" {
		return nil, denied
	}
	key := loginCodePrefix + cookie.Value

	// The attempt is counted before the comparison, so parallel guesses count too.
	tries, err := m.countWithin(c.Context(), loginTriesPrefix+cookie.Value)
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to check code"}
	}
	if tries > maxCodeTries {
		m.rdb.Del(c.Context(), key)
		return nil, denied
	}
	var pending pendingLogin
	data, err := m.rdb.Get(c.Context(), key).Bytes()
	if err != nil || json.Unmarshal(data, &pending) != nil || pending.Email != who ||
		subtle.ConstantTimeCompare([]byte(pending.Code), []byte(req.Code)) != 1 {
		return nil, denied
	}

	// One-time use: only the request that removes the code gets a session.
	if n, err := m.rdb.Del(c.Context(), key).Result(); err != nil || n == 0 {
		return nil, denied
	}
	m.rdb.Del(c.Context(), loginTriesPrefix+cookie.Value)

	// Re-fetch the user to ensure they still exist
	user, err := m.adminRepo.FindByEmail(c.Context(), req.Email)
	if err != nil || user == nil {
		return nil, fuego.UnauthorizedError{Title: "account not found"}
	}

	// Create session
	sessionID, err := generateSessionID()
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to create session"}
	}

	session := SessionData{
		UserID:    user.ID,
		Email:     user.Email,
		Role:      user.Role,
		CreatedAt: time.Now(),
	}
	sessionJSON, _ := json.Marshal(session)

	sessionKey := sessionPrefix + sessionID
	if err := m.rdb.Set(c.Context(), sessionKey, sessionJSON, defaultSessionTTL).Err(); err != nil {
		return nil, fuego.InternalServerError{Title: "failed to store session"}
	}

	// Set HTTP-only cookie
	http.SetCookie(c.Response(), m.sessionCookie(sessionID, int(defaultSessionTTL.Seconds())))

	return loginResponse{Email: user.Email}, nil
}

func (m *AuthModule) logout(c fuego.ContextNoBody) (any, error) {
	cookie, err := c.Request().Cookie("session")
	if err == nil {
		m.rdb.Del(c.Context(), sessionPrefix+cookie.Value)
	}

	http.SetCookie(c.Response(), m.sessionCookie("", -1))

	return map[string]string{"status": "logged_out"}, nil
}

func (m *AuthModule) me(c fuego.ContextNoBody) (any, error) {
	session, ok := c.Context().Value(AdminUserContextKey).(*SessionData)
	if !ok || session == nil {
		return nil, fuego.UnauthorizedError{Title: "not authenticated"}
	}
	return meResponse{
		Email:     session.Email,
		Role:      session.Role,
		CreatedAt: session.CreatedAt,
	}, nil
}

func (m *AuthModule) listAdminUsers(c fuego.ContextNoBody) (any, error) {
	users, err := m.adminRepo.List(c.Context())
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to list admin users"}
	}
	result := make([]adminUserResponse, 0, len(users))
	for _, u := range users {
		result = append(result, adminUserResponse{
			ID:        u.ID,
			Email:     u.Email,
			Role:      u.Role,
			CreatedAt: u.CreatedAt,
		})
	}
	return result, nil
}

func (m *AuthModule) addAdminUser(c fuego.ContextWithBody[addAdminUserBody]) (any, error) {
	session := c.Context().Value(AdminUserContextKey).(*SessionData)

	req, err := c.Body()
	if err != nil {
		return nil, fuego.BadRequestError{Title: "invalid request body", Detail: err.Error()}
	}

	// Validate role assignment hierarchy:
	//   super_admin can assign any role
	//   admin can only assign viewer or admin (not super_admin)
	if session.Role != model.RoleSuperAdmin && req.Role == model.RoleSuperAdmin {
		return nil, fuego.ForbiddenError{Title: "cannot assign super_admin role"}
	}

	switch req.Role {
	case model.RoleViewer, model.RoleAdmin, model.RoleSuperAdmin:
	default:
		return nil, fuego.BadRequestError{Title: "unknown role"}
	}

	// Check if email already exists
	existing, _ := m.adminRepo.FindByEmail(c.Context(), req.Email)
	if existing != nil {
		return nil, fuego.ConflictError{Title: "email already registered as admin"}
	}

	// created_by is a UUID: resolve the author's account from the session email.
	var createdBy *string
	if author, err := m.adminRepo.FindByEmail(c.Context(), session.Email); err == nil && author != nil {
		createdBy = &author.ID
	}

	user, err := m.adminRepo.Create(c.Context(), req.Email, req.Role, createdBy)
	if err != nil {
		return nil, fuego.InternalServerError{Title: "failed to create admin user"}
	}

	return adminUserResponse{
		ID:        user.ID,
		Email:     user.Email,
		Role:      user.Role,
		CreatedAt: user.CreatedAt,
	}, nil
}

func (m *AuthModule) deleteAdminUser(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")

	session := c.Context().Value(AdminUserContextKey).(*SessionData)

	// Prevent deleting yourself
	target, err := m.adminRepo.FindByEmail(c.Context(), session.Email)
	if err == nil && target != nil && target.ID == id {
		return nil, fuego.BadRequestError{Title: "cannot delete your own account"}
	}

	if err := m.adminRepo.Delete(c.Context(), id); err != nil {
		return nil, fuego.NotFoundError{Title: "admin user not found"}
	}

	return map[string]string{"status": "deleted"}, nil
}

// --- Middleware ---

// adminFinder is the account lookup the session check needs.
type adminFinder interface {
	FindByEmail(ctx context.Context, email string) (*model.AdminUser, error)
}

// SessionAuthMiddleware validates the session cookie against Redis, then the
// account itself, so that a removal or a role change applies at once.
func SessionAuthMiddleware(rdb *redis.Client, admins adminFinder) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			cookie, err := r.Cookie("session")
			if err != nil {
				http.Error(w, `{"error":"unauthorized","message":"missing session cookie"}`, http.StatusUnauthorized)
				return
			}

			key := sessionPrefix + cookie.Value
			data, err := rdb.Get(r.Context(), key).Bytes()
			if err != nil {
				http.Error(w, `{"error":"unauthorized","message":"invalid or expired session"}`, http.StatusUnauthorized)
				return
			}

			var session SessionData
			if err := json.Unmarshal(data, &session); err != nil {
				http.Error(w, `{"error":"unauthorized","message":"corrupted session"}`, http.StatusUnauthorized)
				return
			}

			user, err := admins.FindByEmail(r.Context(), session.Email)
			if err != nil {
				slog.Error("session account lookup failed", "error", err)
				http.Error(w, `{"error":"internal","message":"cannot check account"}`, http.StatusInternalServerError)
				return
			}
			// A deleted then re-added address is another account.
			if user == nil || user.ID != session.UserID {
				rdb.Del(r.Context(), key)
				http.Error(w, `{"error":"unauthorized","message":"account removed"}`, http.StatusUnauthorized)
				return
			}
			session.Role = user.Role

			ctx := context.WithValue(r.Context(), AdminUserContextKey, &session)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireRole returns middleware that rejects if the admin's role is below the required level.
// Hierarchy: viewer < admin < super_admin
func RequireRole(minRole model.AdminRole) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			session, ok := r.Context().Value(AdminUserContextKey).(*SessionData)
			if !ok || session == nil {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}

			if !roleAtLeast(session.Role, minRole) {
				http.Error(w, `{"error":"forbidden","message":"insufficient permissions"}`, http.StatusForbidden)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

// roleAtLeast checks if the given role is at least the minimum required.
// RequireRoleForWrite returns middleware that enforces the minimum role only on non-GET requests.
// GET requests pass through for all authenticated roles (viewer can view).
// POST/PUT/DELETE require the given minRole.
func RequireRoleForWrite(minRole model.AdminRole) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// GET requests are read-only — allow all authenticated users
			if r.Method == http.MethodGet {
				next.ServeHTTP(w, r)
				return
			}

			// Write operations require minimum role
			session, ok := r.Context().Value(AdminUserContextKey).(*SessionData)
			if !ok || session == nil {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}

			if !roleAtLeast(session.Role, minRole) {
				http.Error(w, `{"error":"forbidden","message":"insufficient permissions"}`, http.StatusForbidden)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func roleAtLeast(role, min model.AdminRole) bool {
	return roleRank(role) >= roleRank(min)
}

func roleRank(role model.AdminRole) int {
	switch role {
	case model.RoleSuperAdmin:
		return 3
	case model.RoleAdmin:
		return 2
	case model.RoleViewer:
		return 1
	default:
		return 0
	}
}

// --- Helpers ---

func generateLoginCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(100000000))
	if err != nil {
		return "", fmt.Errorf("generate login code: %w", err)
	}
	return fmt.Sprintf("%08d", n.Int64()), nil
}

func generateSessionID() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate session id: %w", err)
	}
	return hex.EncodeToString(b), nil
}

const loginCodeEmailHTML = `<!DOCTYPE html>
<html>
<body style="font-family: sans-serif; padding: 32px;">
  <h2>Notifier Admin Login</h2>
  <p>Your login code is:</p>
  <p style="font-size: 32px; font-weight: bold; letter-spacing: 8px; text-align: center; padding: 16px; background: #f3f4f6; border-radius: 8px;">%s</p>
  <p>This code expires in %d minutes.</p>
  <p>If you did not request this code, you can safely ignore this email.</p>
</body>
</html>`
