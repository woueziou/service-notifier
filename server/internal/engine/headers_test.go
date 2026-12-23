package engine

import (
	"strings"
	"testing"
)

func TestHeaderValueStaysOnOneLine(t *testing.T) {
	if got := headerValue("Bonjour\r\nReply-To: x@evil.test"); strings.ContainsAny(got, "\r\n") {
		t.Fatalf("got %q", got)
	}
}
