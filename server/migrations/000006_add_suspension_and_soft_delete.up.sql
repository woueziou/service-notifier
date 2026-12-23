ALTER TABLE consumers
    ADD COLUMN suspended_reason TEXT NOT NULL DEFAULT '',
    ADD COLUMN suspended_at     TIMESTAMPTZ,
    ADD COLUMN deleted_at       TIMESTAMPTZ;
