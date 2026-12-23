package service

import (
	"context"
	"errors"
	"testing"

	"woueziou/notifier/internal/model"
)

func TestEnqueueRefusesMultilineSubject(t *testing.T) {
	s := NewDispatchService(nil, nil, "", "", 3, "")
	_, err := s.Enqueue(context.Background(), &model.Consumer{}, &model.SendRequest{To: []string{"a@b.test"}, Subject: "x\nBcc: y@z.test", Body: "b"})
	if !errors.Is(err, ErrInvalidSubject) {
		t.Fatalf("err = %v", err)
	}
}
