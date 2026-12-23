package handler

import (
	"errors"
	"net/http"

	"woueziou/notifier/internal/model"
	"woueziou/notifier/internal/service"
	"github.com/go-fuego/fuego"
)

// --- Module: Consumer CRUD --------------------------------------------------

type ConsumerModule struct {
	svc    *service.ConsumerService
	domain string
}

func NewConsumerModule(svc *service.ConsumerService, domain string) *ConsumerModule {
	return &ConsumerModule{svc: svc, domain: domain}
}

func (m *ConsumerModule) Register(s *fuego.Server, middlewares ...func(http.Handler) http.Handler) {
	opts := make([]fuego.RouteOption, len(middlewares))
	for i, mw := range middlewares {
		opts[i] = fuego.OptionMiddleware(mw)
	}

	fuego.Get(s, "/admin/consumers", m.list, opts...)
	fuego.Get(s, "/admin/consumers/{id}", m.getByID, opts...)
	fuego.Post(s, "/admin/consumers", m.create, opts...)
	fuego.Post(s, "/admin/consumers/{id}/rotate-key", m.rotate, opts...)
	fuego.Delete(s, "/admin/consumers/{id}", m.remove, opts...)
}

func (m *ConsumerModule) list(c fuego.ContextNoBody) (any, error) {
	consumers, err := m.svc.List(c.Context())
	if err != nil {
		return nil, err
	}
	return consumers, nil
}

func (m *ConsumerModule) getByID(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	consumer, err := m.svc.GetByID(c.Context(), id)
	if err != nil {
		return nil, fuego.NotFoundError{Title: "Consumer not found"}
	}
	return consumer, nil
}

func (m *ConsumerModule) create(c fuego.ContextWithBody[model.CreateConsumerRequest]) (any, error) {
	req, err := c.Body()
	if err != nil {
		return nil, err
	}

	resp, err := m.svc.Create(c.Context(), &req, m.domain)
	switch {
	case errors.Is(err, service.ErrNameTaken):
		return nil, fuego.ConflictError{Title: "consumer name already exists"}
	case errors.Is(err, service.ErrInvalidPrefix):
		return nil, badRequest("invalid email prefix")
	case err != nil:
		return nil, err
	}
	return resp, nil
}

func (m *ConsumerModule) rotate(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	creds, err := m.svc.Rotate(c.Context(), id)
	if err != nil {
		return nil, consumerError(err)
	}
	return creds, nil
}

func (m *ConsumerModule) remove(c fuego.ContextNoBody) (any, error) {
	id := c.Request().PathValue("id")
	if err := checkID(id); err != nil {
		return nil, err
	}
	if err := m.svc.Delete(c.Context(), id); err != nil {
		return nil, consumerError(err)
	}
	return map[string]string{"status": "deleted"}, nil
}
