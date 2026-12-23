package handler

import "context"

type auditKey struct{}

// AuditInfo collects what only the handler knows about an audited request.
type AuditInfo struct{ JobID string }

// WithAuditInfo returns a context the handler can write into.
func WithAuditInfo(ctx context.Context) (context.Context, *AuditInfo) {
	info := &AuditInfo{}
	return context.WithValue(ctx, auditKey{}, info), info
}

func setAuditJobID(ctx context.Context, id string) {
	if info, ok := ctx.Value(auditKey{}).(*AuditInfo); ok {
		info.JobID = id
	}
}
