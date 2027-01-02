-- Erasing a patient removes everything about them except the consent they signed.

-- The signed consent outlives its case, so it can no longer point at one with a foreign key.
ALTER TABLE declaration DROP CONSTRAINT fk_declaration_case;

-- The action log no longer stores what was typed in these actions. Clear what it stored before: some of those
-- entries name no patient, so an erase could not find them.
UPDATE audit_log SET payload = NULL
 WHERE payload IS NOT NULL
   AND action IN ('CREATE_PATIENT', 'SELF_REGISTER_PATIENT', 'REGISTER_PATIENT_WITH_CASE',
                  'CREATE_CASE', 'UPDATE_CASE', 'CREATE_SESSION');
UPDATE audit_log_aud SET payload = NULL WHERE payload IS NOT NULL;

-- A refused form's message quoted the values typed in it. Keep the kind of failure only.
UPDATE audit_log SET message = split_part(message, ':', 1)
 WHERE message LIKE '%rejected value%' OR message LIKE 'HttpMessageNotReadableException:%';

-- Messages for cases that were erased before this version.
DELETE FROM notification_outbox_aud a USING notification_outbox o
 WHERE a.id = o.id
   AND o.payload ~ 'caseId=[0-9a-f-]{36}'
   AND NOT EXISTS (SELECT 1 FROM healing_case c WHERE c.id::text = substring(o.payload FROM 'caseId=([0-9a-f-]{36})'));
DELETE FROM notification_outbox o
 WHERE o.payload ~ 'caseId=[0-9a-f-]{36}'
   AND NOT EXISTS (SELECT 1 FROM healing_case c WHERE c.id::text = substring(o.payload FROM 'caseId=([0-9a-f-]{36})'));
