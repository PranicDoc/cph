-- The healer who made a patient registration link, so the link alone decides whose list a patient lands in.
-- Nullable: links made before this carry no healer (they expire within 48 hours), and a later clinic owner
-- can sit beside it. No foreign key, as the link is short-lived and erasing a healer must not be blocked by it.
ALTER TABLE registration_link ADD COLUMN healer_id UUID;
