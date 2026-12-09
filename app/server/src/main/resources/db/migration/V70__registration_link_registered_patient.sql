-- The patient who registered through a registration link, so the link opens the first case only for that patient.
-- records_registration is set on links made from this version on: such a link opens a case only for its
-- registered patient. Links made by an earlier version keep it null and may already have had their patient
-- registered without a record, so while no patient is recorded they accept only a patient added since the link
-- was sent (they expire within 48 hours). Both columns are nullable, so an earlier version keeps working with them.
-- No foreign key, as the link is short-lived and erasing a patient must not be blocked by it.
ALTER TABLE registration_link ADD COLUMN registered_patient_id UUID;
ALTER TABLE registration_link ADD COLUMN records_registration BOOLEAN;
