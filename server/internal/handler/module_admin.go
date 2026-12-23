package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"woueziou/notifier/internal/model"
	"woueziou/notifier/internal/repository"
	"woueziou/notifier/internal/service"

	"github.com/go-fuego/fuego"
	"github.com/redis/go-redis/v9"
)

// --- Module: Admin (jobs, DLQ, suspend, activity, audit) --------------------

type AdminModule struct {
	rdb          *redis.Client
	dlqStream    string
	jobStream    string
	jobRepo      *repository.JobRepo
	consumerRepo *repository.ConsumerRepo
	auditRepo    *repository.AuditRepo
	dispatch     *service.DispatchService
	config       Config
}

// Config is what the console needs to know about the server settings. No secret.
type Config struct {
	SenderDomain         string  `json:"sender_domain"`
	RateLimitPerConsumer int     `json:"rate_limit_per_consumer"`
	RateLimitPerIP       int     `json:"rate_limit_per_ip"`
	MaxRetries           int     `json:"max_retries"`
	MaxBounceRate        float64 `json:"max_bounce_rate"`
	MinJobsForBounce     int     `json:"min_jobs_for_bounce"`
}

func NewAdminModule(rdb *redis.Client, dlqStream, jobStream string, jobRepo *repository.JobRepo, consumerRepo *repository.ConsumerRepo, auditRepo *repository.AuditRepo, dispatch *service.DispatchService, config Config) *AdminModule {
	return &AdminModule{
		rdb:          rdb,
		dlqStream:    dlqStream,
		jobStream:    jobStream,
		jobRepo:      jobRepo,
		consumerRepo: consumerRepo,
		auditRepo:    auditRepo,
		dispatch:     dispatch,
		config:       config,
	}
}

func (m *AdminModule) Register(s *fuego.Server, middlewares ...func(http.Handler) http.Handler) {
	opts := make([]fuego.RouteOption, len(middlewares))
	for i, mw := range middlewares {
		opts[i] = fuego.OptionMiddleware(mw)
	}

	fuego.Post(s, "/admin/consumers/{id}/suspend", m.suspendConsumer, opts...)
	fuego.Post(s, "/admin/consumers/{id}/reactivate", m.reactivateConsumer, opts...)

	fuego.Get(s, "/admin/dlq", m.listDLQ, opts...)
	fuego.Post(s, "/admin/dlq/{id}/replay", m.replayDLQ, opts...)
	fuego.Post(s, "/admin/dlq/replay", m.replayManyDLQ, opts...)

	fuego.Get(s, "/admin/jobs", m.listJobs, opts...)
	fuego.Get(s, "/admin/jobs/{id}", m.getJob, opts...)
	fuego.Post(s, "/admin/jobs/{id}/resend", m.resendJob, opts...)

	fuego.Get(s, "/admin/stats/activity", m.activity, opts...)
	fuego.Get(s, "/admin/audit-logs", m.auditLogs, opts...)
	fuego.Get(s, "/admin/config", m.getConfig, opts...)
}

func (m *AdminModule) suspendConsumer(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	if err := m.consumerRepo.Suspend(c.Context(), id, "manual admin action"); err != nil {
		return nil, consumerError(err)
	}
	return map[string]string{"status": "suspended"}, nil
}

func (m *AdminModule) reactivateConsumer(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	if err := m.consumerRepo.Reactivate(c.Context(), id); err != nil {
		return nil, consumerError(err)
	}
	return map[string]string{"status": "reactivated"}, nil
}

type dlqEntry struct {
	ID     string                 `json:"id"`
	Fields map[string]interface{} `json:"fields"`
}

type dlqPage struct {
	Entries    []dlqEntry `json:"entries"`
	Total      int64      `json:"total"`
	NextCursor string     `json:"next_cursor,omitempty"`
}

var streamIDPattern = regexp.MustCompile(`^\d+-\d+$`)

// listDLQ returns the newest failures first; cursor is the last id of the previous page.
func (m *AdminModule) listDLQ(c fuego.ContextNoBody) (any, error) {
	q := c.Request().URL.Query()
	count, err := intParam(q.Get("count"), 50, 1, 1000)
	if err != nil {
		return nil, err
	}
	end := "+"
	if cursor := q.Get("cursor"); cursor != "" {
		if !streamIDPattern.MatchString(cursor) {
			return nil, badRequest("invalid cursor")
		}
		end = "(" + cursor
	}

	total, err := m.rdb.XLen(c.Context(), m.dlqStream).Result()
	if err != nil {
		return nil, err
	}
	msgs, err := m.rdb.XRevRangeN(c.Context(), m.dlqStream, end, "-", int64(count)).Result()
	if err != nil {
		return nil, err
	}

	page := dlqPage{Entries: make([]dlqEntry, 0, len(msgs)), Total: total}
	for _, e := range msgs {
		page.Entries = append(page.Entries, dlqEntry{ID: e.ID, Fields: e.Values})
	}
	if len(msgs) == count {
		page.NextCursor = msgs[len(msgs)-1].ID
	}
	return page, nil
}

var errDLQNotFound = errors.New("DLQ message not found")

// moveScript claims a DLQ entry and re-enqueues it in one step, so that a
// message is never in neither stream. It returns nil if already claimed.
var moveScript = redis.NewScript(`
if redis.call('XDEL', KEYS[1], ARGV[1]) == 0 then return nil end
return redis.call('XADD', KEYS[2], '*', unpack(ARGV, 2))
`)

// replay moves one message back to the job stream, as a fresh send.
func (m *AdminModule) replay(ctx context.Context, msgID string) error {
	if !streamIDPattern.MatchString(msgID) {
		return errDLQNotFound
	}
	// Once started, a replay completes even if the client goes away.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()

	entries, err := m.rdb.XRangeN(ctx, m.dlqStream, msgID, msgID, 1).Result()
	if err != nil {
		return err
	}
	if len(entries) == 0 {
		return errDLQNotFound
	}

	original := entries[0].Values
	args := []interface{}{msgID, "retry_count", 0}
	for k, v := range original {
		switch k {
		case "failed_at", "last_error", "next_attempt", "retry_count":
			continue
		}
		args = append(args, k, v)
	}

	// Reset the job before the worker can see the message, never after.
	jobID, _ := original["job_id"].(string)
	lastError, _ := original["last_error"].(string)
	known := uuidPattern.MatchString(jobID)
	if known {
		if err := m.jobRepo.MarkPending(ctx, jobID); err != nil {
			return err
		}
	}

	err = moveScript.Run(ctx, m.rdb, []string{m.dlqStream, m.jobStream}, args...).Err()
	if errors.Is(err, redis.Nil) {
		return errDLQNotFound
	}
	if err != nil && known {
		if back := m.jobRepo.MarkFailed(ctx, jobID, lastError); back != nil {
			slog.Error("failed to restore job after replay error", "job_id", jobID, "error", back)
		}
	}
	return err
}

func (m *AdminModule) replayDLQ(c fuego.ContextNoBody) (any, error) {
	err := m.replay(c.Context(), c.Request().PathValue("id"))
	if errors.Is(err, errDLQNotFound) {
		return nil, fuego.NotFoundError{Title: errDLQNotFound.Error()}
	}
	if err != nil {
		return nil, err
	}
	return map[string]string{"status": "replayed", "message": "re-enqueued to " + m.jobStream}, nil
}

type bulkReplayBody struct {
	IDs []string `json:"ids" validate:"required,min=1,max=200"`
}

type replayResult struct {
	ID    string `json:"id"`
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

func (m *AdminModule) replayManyDLQ(c fuego.ContextWithBody[bulkReplayBody]) (any, error) {
	req, err := c.Body()
	if err != nil {
		return nil, badRequest("invalid request body")
	}
	if len(req.IDs) == 0 || len(req.IDs) > 200 {
		return nil, badRequest("between 1 and 200 ids expected")
	}
	results := make([]replayResult, 0, len(req.IDs))
	for _, id := range req.IDs {
		if c.Context().Err() != nil {
			break // nobody is waiting: leave the rest in the DLQ
		}
		r := replayResult{ID: id, OK: true}
		if err := m.replay(c.Context(), id); err != nil {
			r.OK, r.Error = false, "replay failed"
			if errors.Is(err, errDLQNotFound) {
				r.Error = errDLQNotFound.Error()
			} else {
				slog.Error("bulk replay failed", "id", id, "error", err)
			}
		}
		results = append(results, r)
	}
	return map[string][]replayResult{"results": results}, nil
}

func timeParam(raw string) (*time.Time, error) {
	if raw == "" {
		return nil, nil
	}
	t, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return nil, badRequest("dates must be RFC 3339")
	}
	return &t, nil
}

func (m *AdminModule) listJobs(c fuego.ContextNoBody) (any, error) {
	q := c.Request().URL.Query()
	f := repository.JobFilter{
		ConsumerID: q.Get("consumer_id"),
		Status:     q.Get("status"),
		Query:      strings.ReplaceAll(q.Get("q"), "\x00", ""),
		Sort:       q.Get("sort"),
		Ascending:  q.Get("order") == "asc",
	}
	if f.ConsumerID != "" {
		if err := checkID(f.ConsumerID); err != nil {
			return nil, err
		}
	}
	switch model.JobStatus(f.Status) {
	case "", model.JobStatusPending, model.JobStatusDelivered, model.JobStatusFailed, model.JobStatusBounced:
	default:
		return nil, badRequest("unknown status")
	}
	if f.Sort != "" && repository.JobSortColumns[f.Sort] == "" {
		return nil, badRequest("unknown sort column")
	}
	if o := q.Get("order"); o != "" && o != "asc" && o != "desc" {
		return nil, badRequest("order must be asc or desc")
	}
	var err error
	if f.From, err = timeParam(q.Get("from")); err != nil {
		return nil, err
	}
	if f.To, err = timeParam(q.Get("to")); err != nil {
		return nil, err
	}
	if f.Limit, err = intParam(q.Get("limit"), 50, 1, 200); err != nil {
		return nil, err
	}
	if f.Offset, err = intParam(q.Get("offset"), 0, 0, 1<<30); err != nil {
		return nil, err
	}

	jobs, total, err := m.jobRepo.ListAll(c.Context(), f)
	if err != nil {
		return nil, err
	}

	return map[string]interface{}{
		"jobs":   jobs,
		"total":  total,
		"limit":  f.Limit,
		"offset": f.Offset,
	}, nil
}

func (m *AdminModule) getJob(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	job, err := m.jobRepo.GetByID(c.Context(), id)
	if err != nil {
		return nil, fuego.NotFoundError{Title: "Job not found"}
	}
	return job, nil
}

// resendJob sends a copy of an existing message, under the same consumer.
func (m *AdminModule) resendJob(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	job, err := m.jobRepo.GetByID(c.Context(), id)
	if err != nil {
		return nil, fuego.NotFoundError{Title: "Job not found"}
	}
	consumer, err := m.consumerRepo.GetByID(c.Context(), job.ConsumerID)
	if err != nil || consumer.Suspended || !consumer.Active {
		return nil, fuego.ConflictError{Title: "consumer cannot send"}
	}
	var to []string
	if err := json.Unmarshal([]byte(job.To), &to); err != nil {
		return nil, fuego.ConflictError{Title: "job has no readable recipients"}
	}
	resp, err := m.dispatch.Enqueue(c.Context(), consumer, &model.SendRequest{To: to, Subject: job.Subject, Body: job.Body})
	if errors.Is(err, service.ErrInvalidSubject) {
		return nil, badRequest("subject must be a single line")
	}
	if err != nil {
		return nil, err
	}
	return resp, nil
}

type activityDay struct {
	Date      string `json:"date"`
	Delivered int64  `json:"delivered"`
	Failed    int64  `json:"failed"`
	Bounced   int64  `json:"bounced"`
	Pending   int64  `json:"pending"`
}

// activity returns one row per local day, oldest first, empty days included.
func (m *AdminModule) activity(c fuego.ContextNoBody) (any, error) {
	q := c.Request().URL.Query()
	days, err := intParam(q.Get("days"), 14, 1, 90)
	if err != nil {
		return nil, err
	}
	consumerID := q.Get("consumer_id")
	if consumerID != "" {
		if err := checkID(consumerID); err != nil {
			return nil, err
		}
	}
	tz := q.Get("tz")
	if tz == "" {
		tz = "UTC"
	}
	loc, err := time.LoadLocation(tz)
	if err != nil || tz == "Local" {
		return nil, badRequest("unknown time zone")
	}

	now := time.Now().In(loc)
	first := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, -(days - 1))
	rows, err := m.jobRepo.Activity(c.Context(), first, tz, consumerID)
	if err != nil {
		return nil, err
	}

	out := make([]activityDay, days)
	index := make(map[string]int, days)
	for i := range out {
		out[i].Date = first.AddDate(0, 0, i).Format("2006-01-02")
		index[out[i].Date] = i
	}
	for _, r := range rows {
		i, ok := index[r.Day]
		if !ok {
			continue
		}
		switch r.Status {
		case model.JobStatusDelivered:
			out[i].Delivered = r.Count
		case model.JobStatusFailed:
			out[i].Failed = r.Count
		case model.JobStatusBounced:
			out[i].Bounced = r.Count
		case model.JobStatusPending:
			out[i].Pending = r.Count
		}
	}
	return out, nil
}

func (m *AdminModule) auditLogs(c fuego.ContextNoBody) (any, error) {
	q := c.Request().URL.Query()
	consumerID := q.Get("consumer_id")
	if err := checkID(consumerID); err != nil {
		return nil, err
	}
	limit, err := intParam(q.Get("limit"), 25, 1, 200)
	if err != nil {
		return nil, err
	}
	offset, err := intParam(q.Get("offset"), 0, 0, 1<<30)
	if err != nil {
		return nil, err
	}
	logs, total, err := m.auditRepo.ListByConsumer(c.Context(), consumerID, limit, offset)
	if err != nil {
		return nil, err
	}
	return map[string]interface{}{"logs": logs, "total": total, "limit": limit, "offset": offset}, nil
}

func (m *AdminModule) getConfig(c fuego.ContextNoBody) (any, error) {
	return m.config, nil
}
