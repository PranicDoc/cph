-- Consent asked for before auto-renewal. Not mandatory: it gates subscribing, not signing in.
-- The super admin publishes its text under Legal Documents; until then nobody can subscribe.
INSERT INTO consent_type (id, created_at, updated_at, is_deleted, version, key, label, mandatory, active, system_defined)
VALUES ('00000000-0000-7000-8000-0000000000a1', now(), now(), false, 0, 'AUTO_RENEWAL_TERMS',
        'Auto-renewal Terms', false, true, true)
ON CONFLICT (key) DO NOTHING;
