-- The patient who registered through a registration link, so the link opens the first case only for that patient.
-- Nullable: links opened before this carry none (they expire within 48 hours). No foreign key, as the link is
-- short-lived and erasing a patient must not be blocked by it.
ALTER TABLE registration_link ADD COLUMN registered_patient_id UUID;
