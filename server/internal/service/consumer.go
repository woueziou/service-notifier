package service

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"woueziou/notifier/internal/auth"
	"woueziou/notifier/internal/model"
	"woueziou/notifier/internal/repository"
)

var (
	// ErrNameTaken is returned when the consumer name is already used.
	ErrNameTaken = errors.New("consumer name already exists")
	// ErrInvalidPrefix rejects prefixes that are not a plain e-mail local part.
	ErrInvalidPrefix = errors.New("invalid email prefix")
)

var prefixPattern = regexp.MustCompile(`^[a-z0-9]([a-z0-9._-]{0,98}[a-z0-9])?$`)

type ConsumerService struct {
	repo    *repository.ConsumerRepo
	secrets repository.HMACSecretProvider
}

func NewConsumerService(repo *repository.ConsumerRepo, secrets repository.HMACSecretProvider) *ConsumerService {
	return &ConsumerService{repo: repo, secrets: secrets}
}

func (s *ConsumerService) Create(ctx context.Context, req *model.CreateConsumerRequest, domain string) (*model.CreateConsumerResponse, error) {
	if !prefixPattern.MatchString(req.EmailPrefix) || strings.Contains(req.EmailPrefix, "..") {
		return nil, ErrInvalidPrefix
	}
	if taken, err := s.repo.NameExists(ctx, req.Name); err != nil {
		return nil, fmt.Errorf("check name: %w", err)
	} else if taken {
		return nil, ErrNameTaken
	}

	rawKey, hash, err := auth.Generate()
	if err != nil {
		return nil, fmt.Errorf("generate key: %w", err)
	}

	// Generate HMAC secret for request signing
	rawHMACSecret, err := auth.GenerateHMACSecret()
	if err != nil {
		return nil, fmt.Errorf("generate hmac secret: %w", err)
	}

	encryptedHMACSecret, err := s.secrets.Encrypt(rawHMACSecret)
	if err != nil {
		return nil, fmt.Errorf("encrypt hmac secret: %w", err)
	}

	senderEmail := fmt.Sprintf("%s@%s", req.EmailPrefix, domain)

	consumer, err := s.repo.Create(ctx, req.Name, req.EmailPrefix, senderEmail, hash, encryptedHMACSecret)
	if err != nil {
		return nil, fmt.Errorf("create consumer: %w", err)
	}

	return &model.CreateConsumerResponse{
		ID:          consumer.ID,
		Name:        consumer.Name,
		EmailPrefix: consumer.EmailPrefix,
		SenderEmail: consumer.SenderEmail,
		APIKey:      rawKey, // shown once
		HMACSecret:  rawHMACSecret, // shown once
	}, nil
}

func (s *ConsumerService) GetByID(ctx context.Context, id string) (*model.Consumer, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *ConsumerService) List(ctx context.Context) ([]model.Consumer, error) {
	return s.repo.List(ctx)
}

// Credentials are the secrets of a consumer, readable only when they are issued.
type Credentials struct {
	APIKey     string `json:"api_key"`
	HMACSecret string `json:"hmac_secret"`
}

// Rotate issues new credentials and invalidates the previous ones.
func (s *ConsumerService) Rotate(ctx context.Context, id string) (*Credentials, error) {
	rawKey, hash, err := auth.Generate()
	if err != nil {
		return nil, fmt.Errorf("generate key: %w", err)
	}
	secret, err := auth.GenerateHMACSecret()
	if err != nil {
		return nil, fmt.Errorf("generate hmac secret: %w", err)
	}
	encrypted, err := s.secrets.Encrypt(secret)
	if err != nil {
		return nil, fmt.Errorf("encrypt hmac secret: %w", err)
	}
	if err := s.repo.RotateSecrets(ctx, id, hash, encrypted); err != nil {
		return nil, err
	}
	return &Credentials{APIKey: rawKey, HMACSecret: secret}, nil
}

// Delete removes a consumer while keeping its history.
func (s *ConsumerService) Delete(ctx context.Context, id string) error {
	return s.repo.Delete(ctx, id)
}
