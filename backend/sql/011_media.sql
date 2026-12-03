-- Fotos de perfil subidas. La fila guarda la clave del archivo en el volumen
-- y a qué cuenta pertenece; el archivo en sí vive en MEDIA_DIR, fuera de la DB.
--
-- `account_id` es NULL al borrar la cuenta (ON DELETE SET NULL) sólo para no
-- perder el registro de auditoría; el archivo se borra explícitamente en
-- `DELETE /me` antes de borrar la cuenta.

CREATE TABLE media (
  media_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts (account_id) ON DELETE SET NULL,
  key        text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]+\.(jpg|png|webp)$'),
  mime       text NOT NULL,
  size       integer NOT NULL CHECK (size > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX media_account_idx ON media (account_id);
