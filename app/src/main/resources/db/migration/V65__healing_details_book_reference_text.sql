-- book_reference now holds one book name per selected protocol, which can pass 255 characters.
ALTER TABLE healing_details ALTER COLUMN book_reference TYPE TEXT;
ALTER TABLE healing_details_aud ALTER COLUMN book_reference TYPE TEXT;
