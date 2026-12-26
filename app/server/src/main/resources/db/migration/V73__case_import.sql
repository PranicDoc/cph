-- =============================================================================
-- V73__case_import.sql
-- Import of an old case from a PDF of the healing data sheet. One row per upload:
-- pdfWorker reads the sheet, the healer checks the values, and only then are the
-- patient, case and sessions made. No _aud table: the values are patient details,
-- and they are cleared from the row once the case is saved or the import dropped.
-- =============================================================================

CREATE TABLE case_import (
    id                UUID         NOT NULL,
    healer_id         UUID         NOT NULL,
    file_name         TEXT,                     -- AES-256 encrypted at rest: it can hold a patient's name
    status            VARCHAR(20)  NOT NULL,
    failure_reason    VARCHAR(40),
    attempt           INTEGER      NOT NULL DEFAULT 0,
    dispatched_at     TIMESTAMPTZ,
    page_count        INTEGER      NOT NULL DEFAULT 0,
    result_json       TEXT,                     -- AES-256 encrypted at rest: the values read and corrected
    patient_agreed_at TIMESTAMPTZ  NOT NULL,
    healing_case_id   UUID,
    created_at        TIMESTAMPTZ  NOT NULL,
    updated_at        TIMESTAMPTZ  NOT NULL,
    expires_at        TIMESTAMPTZ  NOT NULL,
    version           BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT pk_case_import PRIMARY KEY (id),
    CONSTRAINT fk_case_import_healer FOREIGN KEY (healer_id) REFERENCES healer(id),
    -- A saved import only points at its case; erasing the case clears the pointer.
    CONSTRAINT fk_case_import_case FOREIGN KEY (healing_case_id) REFERENCES healing_case(id) ON DELETE SET NULL,
    CONSTRAINT ck_case_import_status CHECK (status IN ('QUEUED','READING','READY','SAVED','FAILED'))
);

CREATE INDEX idx_case_import_healer ON case_import (healer_id, created_at DESC);
CREATE INDEX idx_case_import_case ON case_import (healing_case_id);
