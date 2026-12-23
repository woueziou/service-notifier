package repository

import (
	"context"
	"fmt"

	"woueziou/notifier/internal/model"
	"gorm.io/gorm"
)

type AuditRepo struct {
	db *gorm.DB
}

func NewAuditRepo(db *gorm.DB) *AuditRepo {
	return &AuditRepo{db: db}
}

func (r *AuditRepo) Log(ctx context.Context, entry *model.AuditLog) error {
	if err := r.db.WithContext(ctx).Create(entry).Error; err != nil {
		return fmt.Errorf("audit log: %w", err)
	}
	return nil
}

// ListByConsumer returns the most recent calls of one consumer.
func (r *AuditRepo) ListByConsumer(ctx context.Context, consumerID string, limit, offset int) ([]model.AuditLog, int64, error) {
	logs := []model.AuditLog{}
	query := r.db.WithContext(ctx).Model(&model.AuditLog{}).Where("consumer_id = ?", consumerID)
	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count audit logs: %w", err)
	}
	if err := query.Order("created_at DESC, id DESC").Limit(limit).Offset(offset).Find(&logs).Error; err != nil {
		return nil, 0, fmt.Errorf("list audit logs: %w", err)
	}
	return logs, total, nil
}
