package model

import "time"

type AuditLog struct {
	ID         string    `gorm:"primaryKey;type:uuid;default:gen_random_uuid()" json:"id"`
	ConsumerID string    `gorm:"index;not null" json:"consumer_id"`
	IP         string    `gorm:"type:varchar(45)" json:"ip"`
	Endpoint   string    `gorm:"type:varchar(255)" json:"endpoint"`
	Method     string    `gorm:"type:varchar(10)" json:"method"`
	StatusCode int       `gorm:"type:smallint" json:"status_code"`
	JobID      string    `gorm:"type:varchar(255)" json:"job_id"`
	CreatedAt  time.Time `gorm:"autoCreateTime" json:"created_at"`
}

func (AuditLog) TableName() string {
	return "audit_logs"
}
