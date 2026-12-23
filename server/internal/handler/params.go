package handler

import (
	"errors"
	"regexp"
	"strconv"

	"woueziou/notifier/internal/repository"

	"github.com/go-fuego/fuego"
)

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func badRequest(title string) error { return fuego.BadRequestError{Title: title} }

// checkID rejects values the database could not compare to a UUID.
func checkID(id string) error {
	if !uuidPattern.MatchString(id) {
		return badRequest("invalid identifier")
	}
	return nil
}

func consumerError(err error) error {
	if errors.Is(err, repository.ErrConsumerNotFound) {
		return fuego.NotFoundError{Title: "Consumer not found"}
	}
	return err
}

// intParam reads an optional integer bounded to [min, max].
func intParam(raw string, def, min, max int) (int, error) {
	if raw == "" {
		return def, nil
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n < min || n > max {
		return 0, badRequest("invalid numeric parameter")
	}
	return n, nil
}
