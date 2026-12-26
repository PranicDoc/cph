-- =============================================================================
-- V72__healer_certification_target.sql
-- Certification tracker: the certification a healer works towards and how many
-- closed cases of each type it takes. NULL level = not asked yet, so existing
-- healers are asked at their next sign-in. The case type is not stored: it comes
-- from the page boxes on healing_case.
-- =============================================================================

ALTER TABLE healer ADD COLUMN certification_level         VARCHAR(10);
ALTER TABLE healer ADD COLUMN certification_basic         INTEGER;
ALTER TABLE healer ADD COLUMN certification_advanced      INTEGER;
ALTER TABLE healer ADD COLUMN certification_psychotherapy INTEGER;
ALTER TABLE healer ADD COLUMN certification_from          DATE;
ALTER TABLE healer ADD CONSTRAINT ck_healer_certification_level
    CHECK (certification_level IN ('ACPH', 'CPH', 'CPP', 'NONE'));

-- Envers shadow table (Healer is @Audited).
ALTER TABLE healer_aud ADD COLUMN certification_level         VARCHAR(10);
ALTER TABLE healer_aud ADD COLUMN certification_basic         INTEGER;
ALTER TABLE healer_aud ADD COLUMN certification_advanced      INTEGER;
ALTER TABLE healer_aud ADD COLUMN certification_psychotherapy INTEGER;
ALTER TABLE healer_aud ADD COLUMN certification_from          DATE;
