package worker

import (
	"context"
	"errors"
	"testing"
	"time"

	"woueziou/notifier/internal/engine"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

type failingEngine struct{}

func (failingEngine) Send(context.Context, *engine.EmailMessage) error { return errors.New("down") }

func TestRetryWaitsForItsBackoff(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	ctx := context.Background()
	w := New("w", rdb, failingEngine{}, nil, "jobs", "g", "dlq", 3)

	w.processMessage(ctx, redis.XMessage{ID: "1-1", Values: map[string]interface{}{
		"job_id": "j", "to": `["a@b.test"]`, "body": "<p>é \"x\"</p>", "retry_count": "0",
	}})

	length := func() int64 { return rdb.XLen(ctx, "jobs").Val() }
	w.promoteDue(ctx, time.Now())
	if length() != 0 {
		t.Fatal("retried before the backoff")
	}
	w.promoteDue(ctx, time.Now().Add(3*time.Second))
	w.promoteDue(ctx, time.Now().Add(3*time.Second))
	if length() != 1 {
		t.Fatalf("stream length %d, want exactly 1", length())
	}
	got := rdb.XRange(ctx, "jobs", "-", "+").Val()[0].Values
	if got["retry_count"] != "1" || got["body"] != `<p>é "x"</p>` || got["to"] != `["a@b.test"]` {
		t.Fatalf("message altered: %v", got)
	}
}
