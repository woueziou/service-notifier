package server

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestForwardedAddressNeedsATrustedProxy(t *testing.T) {
	cases := []struct{ peer, xff, want string }{
		{"203.0.113.9:1", "1.2.3.4", "203.0.113.9"},                       // direct caller: header ignored
		{"10.0.0.2:1", "1.2.3.4, 198.51.100.7, 10.0.0.5", "198.51.100.7"}, // forged left part ignored
		{"10.0.0.2:1", "", "10.0.0.2"},
		{"10.0.0.2:1", "junk7, 10.0.0.5", "10.0.0.5"}, // forged non-address ignored
	}
	for _, c := range cases {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.RemoteAddr = c.peer
		if c.xff != "" {
			r.Header.Set("X-Forwarded-For", c.xff)
		}
		if got := extractIP(r); got != c.want {
			t.Errorf("peer %s xff %q: got %s, want %s", c.peer, c.xff, got, c.want)
		}
	}
}

func TestCORSCredentialsNeedAListedOrigin(t *testing.T) {
	for _, c := range []struct{ allowed, origin, wantOrigin, wantCreds string }{
		{"", "https://evil.test", "", ""},
		{"*", "https://evil.test", "*", ""},
		{"https://ui.test", "https://ui.test", "https://ui.test", "true"},
		{"https://ui.test", "https://evil.test", "", ""},
	} {
		h := CORSMiddleware(c.allowed)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.Header.Set("Origin", c.origin)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		got, creds := rec.Header().Get("Access-Control-Allow-Origin"), rec.Header().Get("Access-Control-Allow-Credentials")
		if got != c.wantOrigin || creds != c.wantCreds {
			t.Errorf("%q from %s: origin %q credentials %q", c.allowed, c.origin, got, creds)
		}
	}
}
