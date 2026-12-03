-- The protocols picked for a case, each with its own book and page. Older cases have none and are
-- still read from protocol_name.
ALTER TABLE healing_details ADD COLUMN protocols JSONB;
ALTER TABLE healing_details_aud ADD COLUMN protocols JSONB;

-- protocol_name stays as the joined names; it must hold as many as are picked.
ALTER TABLE healing_details ALTER COLUMN protocol_name TYPE TEXT;
ALTER TABLE healing_details_aud ALTER COLUMN protocol_name TYPE TEXT;
ALTER TABLE healer_protocol_understanding ALTER COLUMN protocol_name TYPE TEXT;
ALTER TABLE healer_protocol_understanding_aud ALTER COLUMN protocol_name TYPE TEXT;
