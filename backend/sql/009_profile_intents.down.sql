ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS profiles_offers_catalog_chk,
  DROP CONSTRAINT IF EXISTS profiles_seeks_catalog_chk,
  DROP CONSTRAINT IF EXISTS profiles_offers_len_chk,
  DROP CONSTRAINT IF EXISTS profiles_seeks_len_chk;

ALTER TABLE profiles
  DROP COLUMN IF EXISTS offers,
  DROP COLUMN IF EXISTS seeks;
