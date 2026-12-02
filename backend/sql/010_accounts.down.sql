ALTER TABLE sessions DROP COLUMN IF EXISTS account_id;
ALTER TABLE profiles DROP COLUMN IF EXISTS onboarding_pending;
ALTER TABLE profiles DROP COLUMN IF EXISTS photo_url;
ALTER TABLE profiles DROP COLUMN IF EXISTS bio_text;
ALTER TABLE profiles DROP COLUMN IF EXISTS status_text;
ALTER TABLE profiles DROP COLUMN IF EXISTS account_id;

ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_account_slot_chk;
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_guest_slot_chk;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_guest_slot_chk
  CHECK ((source_type = 'guest') = (demo_slot IS NULL));

ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_guest_slot_chk;
ALTER TABLE sessions
  ADD CONSTRAINT sessions_guest_slot_chk
  CHECK ((source_type = 'guest') = (demo_slot IS NULL));

DROP TABLE IF EXISTS accounts;
