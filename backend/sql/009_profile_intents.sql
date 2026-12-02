-- Busco / Ofrezco del perfil (NearBy).
--
-- `intention` sigue siendo la categoría gruesa del filtro; `seeks`/`offers` son
-- el contenido que ordena la tarjeta: qué quiere hacer la persona y qué ofrece.
-- Catálogo cerrado, 1..3 claves por lado. El texto no vive acá: el cliente lo
-- resuelve con `seek.<clave>` / `offer.<clave>`.

ALTER TABLE profiles
  ADD COLUMN seeks text[],
  ADD COLUMN offers text[];

-- Backfill para bases que ya tienen filas: el seed siguiente pisa estos valores,
-- pero una migración sin backfill dejaría la tabla en NOT NULL imposible.
UPDATE profiles
   SET seeks = CASE intention
                 WHEN 'networking' THEN ARRAY['app_partner', 'cowriting']
                 WHEN 'friendship' THEN ARRAY['coffee', 'football']
                 ELSE ARRAY['coffee', 'chess']
               END,
       offers = CASE intention
                  WHEN 'networking' THEN ARRAY['design', 'contacts']
                  WHEN 'friendship' THEN ARRAY['code', 'music']
                  ELSE ARRAY['ceramics', 'english']
                END;

ALTER TABLE profiles
  ALTER COLUMN seeks SET NOT NULL,
  ALTER COLUMN offers SET NOT NULL;

ALTER TABLE profiles
  ADD CONSTRAINT profiles_seeks_len_chk CHECK (cardinality(seeks) BETWEEN 1 AND 3),
  ADD CONSTRAINT profiles_offers_len_chk CHECK (cardinality(offers) BETWEEN 1 AND 3),
  ADD CONSTRAINT profiles_seeks_catalog_chk CHECK (
    seeks <@ ARRAY[
      'app_partner', 'chess', 'english', 'cowriting',
      'football', 'running', 'coffee', 'music'
    ]::text[]
  ),
  ADD CONSTRAINT profiles_offers_catalog_chk CHECK (
    offers <@ ARRAY[
      'design', 'code', 'contacts', 'classes',
      'photo', 'music', 'ceramics', 'english'
    ]::text[]
  );
