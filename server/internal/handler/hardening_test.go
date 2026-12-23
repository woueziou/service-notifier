package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"woueziou/notifier/internal/model"

	"github.com/alicebob/miniredis/v2"
	"github.com/go-fuego/fuego"
	"github.com/redis/go-redis/v9"
)

func testRedis(t *testing.T) (*miniredis.Miniredis, *redis.Client) {
	mr := miniredis.RunT(t)
	return mr, redis.NewClient(&redis.Options{Addr: mr.Addr()})
}

func verify(s *fuego.Server, challenge, code string) int {
	req := httptest.NewRequest(http.MethodPost, "/auth/verify-login", strings.NewReader(`{"email":"A@b.test","code":"`+code+`"}`))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: challengeCookie, Value: challenge})
	rec := httptest.NewRecorder()
	s.Mux.ServeHTTP(rec, req)
	return rec.Code
}

func TestGuessingOnlyCancelsTheGuessersOwnCode(t *testing.T) {
	mr, rdb := testRedis(t)
	s := fuego.NewServer()
	NewAuthModule(nil, rdb, nil, "", "", true).Register(s)
	mr.Set(loginCodePrefix+"mine", `{"email":"a@b.test","code":"12345678"}`)
	mr.Set(loginCodePrefix+"theirs", `{"email":"a@b.test","code":"87654321"}`)

	for i := 0; i <= maxCodeTries; i++ {
		code := "00000000"
		if i == maxCodeTries {
			code = "87654321" // the right one, too late
		}
		if got := verify(s, "theirs", code); got != http.StatusUnauthorized {
			t.Fatalf("try %d: status %d, want 401", i, got)
		}
	}
	if mr.Exists(loginCodePrefix+"theirs") || !mr.Exists(loginCodePrefix+"mine") {
		t.Fatal("only the guessed challenge should be cancelled")
	}
}

func TestLoginCodeRequestsAreLimited(t *testing.T) {
	mr, rdb := testRedis(t)
	s := fuego.NewServer()
	NewAuthModule(nil, rdb, nil, "", "", true).Register(s)
	mr.Set(loginAskedPrefix+"a@b.test|192.0.2.1", "5") // httptest's client address

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/auth/request-login", strings.NewReader(`{"email":"a@b.test"}`))
	req.Header.Set("Content-Type", "application/json")
	s.Mux.ServeHTTP(rec, req) // a nil repository would panic if the limit let it through
	if rec.Code != http.StatusOK || len(rec.Result().Cookies()) != 0 {
		t.Fatalf("status %d, cookies %v", rec.Code, rec.Result().Cookies())
	}
}

type fakeAdmins struct{ user *model.AdminUser }

func (f fakeAdmins) FindByEmail(context.Context, string) (*model.AdminUser, error) {
	return f.user, nil
}

func TestSessionFollowsTheAccount(t *testing.T) {
	mr, rdb := testRedis(t)
	stored, _ := json.Marshal(SessionData{UserID: "u1", Email: "a@b.test", Role: model.RoleSuperAdmin})

	call := func(admins adminFinder) (int, model.AdminRole) {
		mr.Set(sessionPrefix+"sid", string(stored))
		var role model.AdminRole
		h := SessionAuthMiddleware(rdb, admins)(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
			role = r.Context().Value(AdminUserContextKey).(*SessionData).Role
		}))
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.AddCookie(&http.Cookie{Name: "session", Value: "sid"})
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code, role
	}

	if _, role := call(fakeAdmins{&model.AdminUser{ID: "u1", Role: model.RoleViewer}}); role != model.RoleViewer {
		t.Fatalf("role = %q, want the current one", role)
	}
	if code, _ := call(fakeAdmins{}); code != http.StatusUnauthorized || mr.Exists(sessionPrefix+"sid") {
		t.Fatalf("removed account: status %d, session kept: %v", code, mr.Exists(sessionPrefix+"sid"))
	}
	if code, _ := call(fakeAdmins{&model.AdminUser{ID: "u2", Role: model.RoleAdmin}}); code != http.StatusUnauthorized {
		t.Fatalf("re-added account: status %d, want 401", code)
	}
}

func TestSessionCookieSecureFlag(t *testing.T) {
	if !NewAuthModule(nil, nil, nil, "", "", true).sessionCookie("x", 1).Secure {
		t.Fatal("cookie should be Secure")
	}
	if NewAuthModule(nil, nil, nil, "", "", false).sessionCookie("x", 1).Secure {
		t.Fatal("Secure should be off")
	}
}

func TestLoginCodeGoesToTheStoredAddress(t *testing.T) {
	m := NewAuthModule(nil, nil, nil, "from@b.test", "", true)
	msg := m.loginMessage(&model.AdminUser{Email: "kofi@b.test"}, "12345678")
	if len(msg.To) != 1 || msg.To[0] != "kofi@b.test" {
		t.Fatalf("to = %v", msg.To)
	}
}
