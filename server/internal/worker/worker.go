package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"time"

	"github.com/redis/go-redis/v9"
	"woueziou/notifier/internal/engine"
	"woueziou/notifier/internal/repository"
)

type Worker struct {
	id            string
	rdb           *redis.Client
	emailEngine   engine.EmailEngine
	jobRepo       *repository.JobRepo
	streamName    string
	consumerGroup string
	dlqStream     string
	maxRetries    int
}

func New(id string, rdb *redis.Client, emailEngine engine.EmailEngine, jobRepo *repository.JobRepo,
	streamName, consumerGroup, dlqStream string, maxRetries int) *Worker {
	return &Worker{
		id:            id,
		rdb:           rdb,
		emailEngine:   emailEngine,
		jobRepo:       jobRepo,
		streamName:    streamName,
		consumerGroup: consumerGroup,
		dlqStream:     dlqStream,
		maxRetries:    maxRetries,
	}
}

// Run starts the worker loop. Blocks until ctx is cancelled.
func (w *Worker) Run(ctx context.Context) {
	slog.Info("worker starting", "id", w.id)

	for {
		select {
		case <-ctx.Done():
			slog.Info("worker stopping", "id", w.id)
			return
		default:
		}

		w.promoteDue(ctx, time.Now())

		result, err := w.rdb.XReadGroup(ctx, &redis.XReadGroupArgs{
			Group:    w.consumerGroup,
			Consumer: w.id,
			Streams:  []string{w.streamName, ">"},
			Count:    1,
			Block:    time.Second,
		}).Result()

		if err != nil {
			if err == redis.Nil {
				continue // timeout, no messages
			}
			slog.Error("redis xreadgroup error", "worker", w.id, "error", err)
			time.Sleep(1 * time.Second)
			continue
		}

		for _, stream := range result {
			for _, msg := range stream.Messages {
				w.processMessage(ctx, msg)
			}
		}
	}
}

func (w *Worker) processMessage(ctx context.Context, msg redis.XMessage) {
	fields := msg.Values
	jobID := getField(fields, "job_id")
	consumerID := getField(fields, "consumer_id")
	senderEmail := getField(fields, "sender_email")
	toRaw := getField(fields, "to")
	subject := getField(fields, "subject")
	body := getField(fields, "body")
	retryCount := getIntField(fields, "retry_count")
	maxRetries := w.maxRetries
	if mr := getIntField(fields, "max_retries"); mr > 0 {
		maxRetries = mr
	}

	slog.Info("processing message",
		"worker", w.id,
		"job_id", jobID,
		"consumer_id", consumerID,
		"retry", retryCount,
	)

	// Parse recipients
	var to []string
	if err := json.Unmarshal([]byte(toRaw), &to); err != nil {
		slog.Error("failed to parse recipients", "job_id", jobID, "error", err)
		w.ack(ctx, msg.ID)
		return
	}

	// Send email
	err := w.emailEngine.Send(ctx, &engine.EmailMessage{
		From:    senderEmail,
		To:      to,
		Subject: subject,
		Body:    body,
	})

	if err == nil {
		// Success
		if err := w.jobRepo.MarkDelivered(ctx, jobID); err != nil {
			slog.Error("failed to mark delivered", "job_id", jobID, "error", err)
		}
		w.ack(ctx, msg.ID)
		slog.Info("email delivered", "job_id", jobID)
		return
	}

	// Failure
	slog.Error("email send failed", "job_id", jobID, "error", err, "retry", retryCount)

	if retryCount >= maxRetries {
		// Move to DLQ
		if dlqErr := w.sendToDLQ(ctx, msg, err.Error()); dlqErr != nil {
			slog.Error("failed to move job to DLQ", "job_id", jobID, "error", dlqErr)
			return // left unacknowledged rather than lost
		}
		if err := w.jobRepo.MarkFailed(ctx, jobID, err.Error()); err != nil {
			slog.Error("failed to mark job failed", "job_id", jobID, "error", err)
		}
		w.ack(ctx, msg.ID)
		slog.Warn("job moved to DLQ", "job_id", jobID)
		return
	}

	// Schedule the retry; promoteDue re-enqueues it once the backoff has passed.
	backoff := time.Duration(math.Pow(2, float64(retryCount+1))) * time.Second

	payload, err2 := json.Marshal(map[string]interface{}{
		"job_id":       jobID,
		"consumer_id":  consumerID,
		"sender_email": senderEmail,
		"to":           toRaw,
		"subject":      subject,
		"body":         body,
		"retry_count":  retryCount + 1,
		"max_retries":  maxRetries,
		"created_at":   time.Now().UTC().Format(time.RFC3339),
		"last_error":   err.Error(),
	})
	if err2 == nil {
		err2 = w.rdb.ZAdd(ctx, w.delayedKey(), redis.Z{
			Score:  float64(time.Now().Add(backoff).UnixMilli()),
			Member: string(payload),
		}).Err()
	}
	if err2 != nil {
		slog.Error("failed to schedule retry", "job_id", jobID, "error", err2)
		return // left unacknowledged rather than lost
	}
	w.ack(ctx, msg.ID)
}

func (w *Worker) delayedKey() string { return w.streamName + ":delayed" }

// promoteScript moves due retries to the stream in one step, so that several
// workers never enqueue the same one twice.
var promoteScript = redis.NewScript(`
local due = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, 20)
for _, member in ipairs(due) do
  local args = {}
  for k, v in pairs(cjson.decode(member)) do
    args[#args + 1] = k
    args[#args + 1] = tostring(v)
  end
  redis.call('XADD', KEYS[2], '*', unpack(args))
  redis.call('ZREM', KEYS[1], member)
end
return #due
`)

func (w *Worker) promoteDue(ctx context.Context, now time.Time) {
	err := promoteScript.Run(ctx, w.rdb, []string{w.delayedKey(), w.streamName}, now.UnixMilli()).Err()
	if err != nil && ctx.Err() == nil {
		slog.Error("failed to promote retries", "worker", w.id, "error", err)
	}
}

func (w *Worker) sendToDLQ(ctx context.Context, msg redis.XMessage, lastError string) error {
	values := make(map[string]interface{})
	for k, v := range msg.Values {
		values[k] = v
	}
	values["last_error"] = lastError
	values["failed_at"] = time.Now().UTC().Format(time.RFC3339)

	return w.rdb.XAdd(ctx, &redis.XAddArgs{
		Stream: w.dlqStream,
		Values: values,
	}).Err()
}

func (w *Worker) ack(ctx context.Context, msgID string) {
	if err := w.rdb.XAck(ctx, w.streamName, w.consumerGroup, msgID).Err(); err != nil {
		slog.Error("failed to ack message", "msg_id", msgID, "error", err)
	}
}

func getField(fields map[string]interface{}, key string) string {
	if v, ok := fields[key]; ok && v != nil {
		return fmt.Sprintf("%v", v)
	}
	return ""
}

func getIntField(fields map[string]interface{}, key string) int {
	if v, ok := fields[key]; ok && v != nil {
		var i int
		if _, err := fmt.Sscanf(fmt.Sprintf("%v", v), "%d", &i); err == nil {
			return i
		}
	}
	return 0
}
