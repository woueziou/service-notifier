package repository

import (
	"context"
	"fmt"
	"strings"
	"time"

	"woueziou/notifier/internal/model"
	"gorm.io/gorm"
)

type JobRepo struct {
	db *gorm.DB
}

func NewJobRepo(db *gorm.DB) *JobRepo {
	return &JobRepo{db: db}
}

func (r *JobRepo) Create(ctx context.Context, job *model.Job) error {
	if err := r.db.WithContext(ctx).Create(job).Error; err != nil {
		return fmt.Errorf("create job: %w", err)
	}
	return nil
}

func (r *JobRepo) GetByID(ctx context.Context, id string) (*model.Job, error) {
	var job model.Job
	if err := r.db.WithContext(ctx).First(&job, "id = ?", id).Error; err != nil {
		return nil, fmt.Errorf("get job: %w", err)
	}
	return &job, nil
}

func (r *JobRepo) ListByConsumer(ctx context.Context, consumerID string, limit, offset int) ([]model.Job, error) {
	var jobs []model.Job
	query := r.db.WithContext(ctx).Where("consumer_id = ?", consumerID).
		Order("created_at DESC").Limit(limit).Offset(offset)
	if err := query.Find(&jobs).Error; err != nil {
		return nil, fmt.Errorf("list jobs: %w", err)
	}
	return jobs, nil
}

// JobFilter selects and orders jobs for the admin list.
type JobFilter struct {
	ConsumerID string
	Status     string
	Query      string     // matched against recipients, subject and id
	From       *time.Time // inclusive
	To         *time.Time // exclusive
	Sort       string     // a key of JobSortColumns, default created_at
	Ascending  bool
	Limit      int
	Offset     int
}

// JobSortColumns is the only source of column names used in ORDER BY.
var JobSortColumns = map[string]string{
	"created_at": "created_at",
	"status":     "status",
	"subject":    "subject",
	"to":         `"to"`,
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// ListAll returns a page of jobs without their bodies, and the total matching the filter.
func (r *JobRepo) ListAll(ctx context.Context, f JobFilter) ([]model.Job, int64, error) {
	jobs := []model.Job{}
	query := r.db.WithContext(ctx).Model(&model.Job{})

	if f.ConsumerID != "" {
		query = query.Where("consumer_id = ?", f.ConsumerID)
	}
	if f.Status != "" {
		query = query.Where("status = ?", f.Status)
	}
	if f.Query != "" {
		like := "%" + likeEscaper.Replace(strings.ToLower(f.Query)) + "%"
		query = query.Where(
			`LOWER("to") LIKE ? ESCAPE '\' OR LOWER(subject) LIKE ? ESCAPE '\' OR LOWER(CAST(id AS TEXT)) LIKE ? ESCAPE '\'`,
			like, like, like,
		)
	}
	if f.From != nil {
		query = query.Where("created_at >= ?", *f.From)
	}
	if f.To != nil {
		query = query.Where("created_at < ?", *f.To)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count jobs: %w", err)
	}

	column, ok := JobSortColumns[f.Sort]
	if !ok {
		column = "created_at"
	}
	dir := " DESC"
	if f.Ascending {
		dir = " ASC"
	}
	// id breaks ties so that pages stay stable.
	if err := query.Omit("body").Order(column + dir + ", id" + dir).
		Limit(f.Limit).Offset(f.Offset).Find(&jobs).Error; err != nil {
		return nil, 0, fmt.Errorf("list jobs: %w", err)
	}

	return jobs, total, nil
}

// MarkPending resets a job that is about to be replayed.
func (r *JobRepo) MarkPending(ctx context.Context, id string) error {
	return r.db.WithContext(ctx).Model(&model.Job{}).
		Where("id = ? AND status = ?", id, model.JobStatusFailed).
		Updates(map[string]interface{}{"status": model.JobStatusPending, "error": ""}).Error
}

// DayCount is the number of jobs of one status on one local day.
type DayCount struct {
	Day    string
	Status model.JobStatus
	Count  int64
}

// Activity counts jobs per local day and status since the given instant (PostgreSQL).
func (r *JobRepo) Activity(ctx context.Context, since time.Time, timezone, consumerID string) ([]DayCount, error) {
	var rows []DayCount
	query := r.db.WithContext(ctx).Model(&model.Job{}).
		Select("to_char(created_at AT TIME ZONE ?, 'YYYY-MM-DD') AS day, status, COUNT(*) AS count", timezone).
		Where("created_at >= ?", since)
	if consumerID != "" {
		query = query.Where("consumer_id = ?", consumerID)
	}
	if err := query.Group("1, 2").Scan(&rows).Error; err != nil {
		return nil, fmt.Errorf("job activity: %w", err)
	}
	return rows, nil
}

func (r *JobRepo) MarkDelivered(ctx context.Context, id string) error {
	now := time.Now()
	if err := r.db.WithContext(ctx).Model(&model.Job{}).
		Where("id = ?", id).
		Updates(map[string]interface{}{
			"status":       model.JobStatusDelivered,
			"delivered_at": &now,
			"error":        "",
		}).Error; err != nil {
		return fmt.Errorf("mark delivered: %w", err)
	}
	return nil
}

func (r *JobRepo) MarkFailed(ctx context.Context, id, errMsg string) error {
	if err := r.db.WithContext(ctx).Model(&model.Job{}).
		Where("id = ?", id).
		Updates(map[string]interface{}{
			"status": model.JobStatusFailed,
			"error":  errMsg,
		}).Error; err != nil {
		return fmt.Errorf("mark failed: %w", err)
	}
	return nil
}

// GetBounceRate returns the bounce rate (failed / total) and total job count for a consumer.
func (r *JobRepo) GetBounceRate(ctx context.Context, consumerID string) (float64, int64, error) {
	var total int64
	if err := r.db.WithContext(ctx).Model(&model.Job{}).
		Where("consumer_id = ?", consumerID).
		Count(&total).Error; err != nil {
		return 0, 0, fmt.Errorf("count jobs: %w", err)
	}

	if total == 0 {
		return 0, 0, nil
	}

	var failed int64
	if err := r.db.WithContext(ctx).Model(&model.Job{}).
		Where("consumer_id = ? AND status IN ?", consumerID, []model.JobStatus{model.JobStatusFailed, model.JobStatusBounced}).
		Count(&failed).Error; err != nil {
		return 0, 0, fmt.Errorf("count failed: %w", err)
	}

	return float64(failed) / float64(total), total, nil
}
