-- When a healer's password was last changed or reset. Sign-in tokens issued before it are no longer accepted.
-- Nullable with no default: existing healers have never changed it, so nobody is signed out by this migration,
-- and the previous release ignores the column.
ALTER TABLE healer ADD COLUMN credentials_changed_at TIMESTAMPTZ;

-- Mirror into the audit table so Envers history stays consistent.
ALTER TABLE healer_aud ADD COLUMN credentials_changed_at TIMESTAMPTZ;
