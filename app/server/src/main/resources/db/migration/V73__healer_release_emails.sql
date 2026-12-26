-- =============================================================================
-- V73__healer_release_emails.sql
-- Whether a healer gets the "what's new" email of a release. On by default; they
-- turn it off in Profile.
-- =============================================================================

ALTER TABLE healer ADD COLUMN release_emails BOOLEAN NOT NULL DEFAULT TRUE;

-- Envers shadow table (Healer is @Audited); nullable like every other _aud column.
ALTER TABLE healer_aud ADD COLUMN release_emails BOOLEAN;
