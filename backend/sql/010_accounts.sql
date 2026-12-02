-- Cuentas reales sobre la demo.
--
-- La cuenta vive en `accounts`; su perfil vive en `profiles` con `account_id` y
-- `demo_slot = NULL`. El catálogo demo no cambia: sus filas siguen teniendo slot
-- y se resiembran igual. Una sesión real es una fila de `sessions` con
-- `account_id` y sin slot.
--
-- Los dos CHECK que hoy asumen "sin slot = invitado" se relajan a una sola
-- dirección: un invitado nunca tiene slot, pero un humano sin slot es una
-- cuenta. Sin esto, la primera cuenta real rompería el esquema.

CREATE TABLE accounts (
  account_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub       text NOT NULL UNIQUE CHECK (length(google_sub) > 0),
  email            text NOT NULL DEFAULT '',
  email_verified   boolean NOT NULL DEFAULT false,
  name             text NOT NULL DEFAULT '',
  picture_url      text,
  age_confirmed_at timestamptz,
  terms_accepted_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);

ALTER TABLE profiles
  ADD COLUMN account_id uuid UNIQUE REFERENCES accounts (account_id) ON DELETE SET NULL,
  ADD COLUMN status_text text,
  ADD COLUMN bio_text text,
  ADD COLUMN photo_url text,
  -- Una cuenta recién creada todavía no completó el onboarding. Discovery la
  -- excluye hasta que `PATCH /me` la marque completa. Las filas del catálogo
  -- nacen completas (default false).
  ADD COLUMN onboarding_pending boolean NOT NULL DEFAULT false;

ALTER TABLE sessions
  ADD COLUMN account_id uuid REFERENCES accounts (account_id) ON DELETE SET NULL;

-- El catálogo demo siempre tiene slot. Una cuenta nunca: su presencia es la que
-- la ubica, no un vector autorado.
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_guest_slot_chk;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_guest_slot_chk
  CHECK (source_type <> 'guest' OR demo_slot IS NULL);
ALTER TABLE profiles
  ADD CONSTRAINT profiles_account_slot_chk
  CHECK (account_id IS NULL OR demo_slot IS NULL);

ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_guest_slot_chk;
ALTER TABLE sessions
  ADD CONSTRAINT sessions_guest_slot_chk
  CHECK (source_type <> 'guest' OR demo_slot IS NULL);

CREATE INDEX sessions_account_idx ON sessions (account_id);
CREATE INDEX profiles_onboarding_pending_idx
  ON profiles (region_key)
  WHERE onboarding_pending;

COMMENT ON COLUMN profiles.account_id IS
  'NULL = fila de catálogo demo. Una cuenta real no ocupa slot.';
COMMENT ON COLUMN profiles.onboarding_pending IS
  'true = perfil creado por login pero todavía no completó Busco/Ofrezco/género.';
COMMENT ON COLUMN sessions.account_id IS
  'NULL = sesión demo por slot. Una cuenta real no ocupa slot.';
