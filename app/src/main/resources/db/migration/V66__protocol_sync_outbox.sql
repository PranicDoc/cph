-- Tracks the background update of open cases after a catalog protocol changed. A row without case_id is
-- the whole job (resumed after last_case_id); a row with case_id is one case that could not be updated.
CREATE TABLE protocol_sync_outbox (
    id           UUID PRIMARY KEY,
    created_at   TIMESTAMPTZ NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL,
    created_by   VARCHAR(255),
    updated_by   VARCHAR(255),
    is_deleted   BOOLEAN NOT NULL DEFAULT FALSE,
    version      BIGINT NOT NULL DEFAULT 0,
    protocol_id  UUID NOT NULL,
    case_id      UUID,
    last_case_id UUID,
    status       VARCHAR(20) NOT NULL,
    retry_count  INTEGER NOT NULL DEFAULT 0,
    last_error   VARCHAR(500)
);

CREATE INDEX idx_protocol_sync_status ON protocol_sync_outbox (status, updated_at);
