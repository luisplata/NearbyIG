import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runScript, withDb } from '../helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * El manifiesto del seed, resuelto como lo hace `scripts/seed.mjs`: en el host es
 * `../../contract` y dentro del contenedor es `/seed` (bind mount de compose.dev).
 * Se lee del archivo en vez de clavar el `contract_id`: un contrato nuevo no
 * tiene que poner este test en rojo.
 */
async function seedManifest() {
  const candidates = process.env.SEED_DIR
    ? [resolve(process.env.SEED_DIR)]
    : [resolve(HERE, '..', '..', '..', 'contract'), '/seed'];
  const root = candidates.find((candidate) => existsSync(join(candidate, 'seed', 'manifest.json')));
  assert.ok(root !== undefined, `no encuentro seed/manifest.json (probé ${candidates.join(', ')})`);
  return JSON.parse(await readFile(join(root, 'seed', 'manifest.json'), 'utf8'));
}

/**
 * Migraciones y seeds: el criterio de aceptación es "correrlo dos veces no
 * rompe ni duplica". Se verifica sobre la base real del compose.
 *
 * El rollback completo (`--rollback` borra el esquema) no se corre acá porque
 * esta suite comparte la base con los demás archivos; el comando exacto está en
 * `README.md` y se valida en la aceptación manual del batch.
 */
describe('migraciones y seeds', () => {
  before(async () => {
    await withDb((client) => client.query('SELECT 1'));
  });

  test('toda migración tiene su archivo .down.sql', async () => {
    const entries = await readdir('sql');
    const ups = entries.filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'));
    assert.ok(ups.length > 0);
    for (const up of ups) {
      const down = `${up.slice(0, -'.sql'.length)}.down.sql`;
      assert.ok(entries.includes(down), `falta ${down} para ${up}`);
    }
  });

  test('correr las migraciones dos veces es no-op', async () => {
    const first = await runScript('scripts/migrate.mjs');
    assert.equal(first.code, 0, first.stderr);
    assert.match(first.stdout, /nada que hacer|aplicada\(s\)/);

    const second = await runScript('scripts/migrate.mjs');
    assert.equal(second.code, 0, second.stderr);
    assert.match(second.stdout, /nada que hacer/);

    const { rows } = await withDb((client) =>
      client.query('SELECT count(*)::integer AS count FROM schema_migrations'),
    );
    // Una fila por archivo de migración: el conteo no se clava, así agregar una
    // migración nueva no rompe el test (antes decía `1` y 002 lo puso en rojo).
    const ups = (await readdir('sql')).filter(
      (name) => name.endsWith('.sql') && !name.endsWith('.down.sql'),
    );
    assert.equal(rows[0].count, ups.length, 'una fila por migración aplicada');
  });

  test('correr los seeds dos veces no duplica filas', async () => {
    const first = await runScript('scripts/seed.mjs');
    assert.equal(first.code, 0, first.stderr);

    const countsAfterFirst = await withDb(async (client) => {
      const { rows } = await client.query(`
        SELECT (SELECT count(*)::integer FROM regions) AS regions,
               (SELECT count(*)::integer FROM zones) AS zones,
               (SELECT count(*)::integer FROM profiles) AS profiles
      `);
      return rows[0];
    });
    assert.deepEqual(countsAfterFirst, { regions: 2, zones: 2, profiles: 20 });

    const second = await runScript('scripts/seed.mjs');
    assert.equal(second.code, 0, second.stderr);
    assert.match(second.stdout, /regiones 2→2/);
    assert.match(second.stdout, /zonas 2→2/);
    assert.match(second.stdout, /perfiles 20→20/);

    const countsAfterSecond = await withDb(async (client) => {
      const { rows } = await client.query(`
        SELECT (SELECT count(*)::integer FROM regions) AS regions,
               (SELECT count(*)::integer FROM zones) AS zones,
               (SELECT count(*)::integer FROM profiles) AS profiles
      `);
      return rows[0];
    });
    assert.deepEqual(countsAfterSecond, countsAfterFirst);
  });

  test('seed --check confirma que la base coincide con el manifiesto', async () => {
    const result = await runScript('scripts/seed.mjs', ['--check']);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /coincide con el manifiesto/);
  });

  test('seed --dry-run valida el manifiesto sin escribir', async () => {
    const result = await runScript('scripts/seed.mjs', ['--dry-run']);
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /no se tocó la base/);
  });

  test('los polígonos quedan en SRID 4326, válidos y cerrados', async () => {
    const { rows } = await withDb((client) =>
      client.query(`
        SELECT region_key, zone_key, ST_SRID(polygon) AS srid, ST_IsValid(polygon) AS valid,
               ST_IsClosed(ST_ExteriorRing(polygon)) AS closed
          FROM zones
         ORDER BY region_key
      `),
    );
    assert.equal(rows.length, 2);
    for (const zone of rows) {
      assert.equal(zone.srid, 4326, zone.zone_key);
      assert.equal(zone.valid, true, zone.zone_key);
      assert.equal(zone.closed, true, zone.zone_key);
    }
  });

  test('ST_Covers ubica cada ciudad en su zona y no en la otra', async () => {
    // El polígono `cdmx` es Cancún (catálogo vigente): el punto es Cancún centro.
    const { rows } = await withDb((client) =>
      client.query(`
        SELECT
          (SELECT ST_Covers(polygon, ST_SetSRID(ST_MakePoint(-86.8515, 21.1619), 4326))
             FROM zones WHERE zone_key = 'cdmx') AS cdmx_covers_cdmx,
          (SELECT ST_Covers(polygon, ST_SetSRID(ST_MakePoint(-74.0721, 4.7110), 4326))
             FROM zones WHERE zone_key = 'bogota') AS bogota_covers_bogota,
          (SELECT ST_Covers(polygon, ST_SetSRID(ST_MakePoint(-86.8515, 21.1619), 4326))
             FROM zones WHERE zone_key = 'bogota') AS bogota_covers_cdmx,
          (SELECT ST_Covers(polygon, ST_SetSRID(ST_MakePoint(-74.0721, 4.7110), 4326))
             FROM zones WHERE zone_key = 'cdmx') AS cdmx_covers_bogota
      `),
    );
    assert.deepEqual(rows[0], {
      cdmx_covers_cdmx: true,
      bogota_covers_bogota: true,
      bogota_covers_cdmx: false,
      cdmx_covers_bogota: false,
    });
  });

  /**
   * Rollback de 007 probado de verdad, pero **dentro de una transacción**: la
   * suite comparte la base con los demás archivos, así que el `ROLLBACK` final
   * devuelve el esquema y los datos al estado aplicado. Se prueba el SQL que
   * corre `migrate.mjs --rollback`, no una paráfrasis.
   */
  test('007_privacy aplica y su down deshace exactamente el delta', async () => {
    const up = await readFile('sql/007_privacy.sql', 'utf8');
    const down = await readFile('sql/007_privacy.down.sql', 'utf8');

    const shape = (client) =>
      client
        .query(`
          SELECT to_regclass('public.blocks')        IS NOT NULL AS blocks,
                 to_regclass('public.reports')       IS NOT NULL AS reports,
                 to_regclass('public.notifications') IS NOT NULL AS notifications,
                 EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'presence'
                            AND column_name = 'visibility')        AS visibility,
                 EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'matches'
                            AND column_name = 'bot_zone_key')      AS bot_zone_key
        `)
        .then(({ rows }) => rows[0]);

    const applied = { blocks: true, reports: true, notifications: true, visibility: true, bot_zone_key: true };
    const reverted = { blocks: false, reports: false, notifications: false, visibility: false, bot_zone_key: false };

    await withDb(async (client) => {
      await client.query('BEGIN');
      try {
        const live = await shape(client);
        assert.deepEqual(
          {
            blocks: live.blocks,
            reports: live.reports,
            notifications: live.notifications,
            visibility: live.visibility,
          },
          { blocks: true, reports: true, notifications: true, visibility: true },
          'la migración está aplicada en la base viva',
        );
        // `bot_zone_key` no se asserta contra la base viva: una migración
        // posterior (008) puede haberla borrado. Su ciclo se prueba en el par
        // down/up de abajo, que es el delta completo de 007.
        await client.query(down);
        assert.deepEqual(await shape(client), reverted, 'el down se lleva las tablas y las columnas');
        await client.query(up);
        assert.deepEqual(await shape(client), applied, 'el up vuelve a dejar el delta completo');
      } finally {
        await client.query('ROLLBACK');
      }
    });
  });

  /**
   * Rollback de 008 probado de verdad, pero **dentro de una transacción**: la
   * suite comparte la base con los demás archivos, así que el `ROLLBACK` final
   * devuelve el esquema y los datos al estado aplicado.
   *
   * El orden es el del runbook: `008` aplicada → su `down` deja el esquema
   * post-007 vacío → `004_bots_anchor.down.sql` corre **sin lanzar** (era el bug:
   * un `ALTER TABLE bots` sobre una tabla que 008 se llevó) → `008` vuelve a
   * subir. Se ejecuta el SQL real de los archivos, no una paráfrasis.
   */
  test('008_drop_bots baja a post-007 y vuelve a subir sin perder el vocabulario', async () => {
    const up = await readFile('sql/008_drop_bots.sql', 'utf8');
    const down = await readFile('sql/008_drop_bots.down.sql', 'utf8');
    const down004 = await readFile('sql/004_bots_anchor.down.sql', 'utf8');

    const shape = (client) =>
      client
        .query(`
          SELECT to_regclass('public.bots')             IS NOT NULL AS bots,
                 to_regclass('public.bot_waypoints')    IS NOT NULL AS bot_waypoints,
                 to_regclass('public.presence_anchors') IS NOT NULL AS presence_anchors,
                 EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'matches'
                            AND column_name = 'bot_zone_key')      AS bot_zone_key,
                 EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = 'bots'
                            AND column_name = 'anchor')            AS anchor,
                 (SELECT pg_get_constraintdef(oid) FROM pg_constraint
                   WHERE conname = 'events_event_type_check')      AS events_check,
                 (SELECT pg_get_constraintdef(oid) FROM pg_constraint
                   WHERE conname = 'profiles_source_type_check')   AS profiles_check,
                 (SELECT pg_get_constraintdef(oid) FROM pg_constraint
                   WHERE conname = 'sessions_source_type_check')   AS sessions_check
        `)
        .then(({ rows }) => rows[0]);

    /** `'bot'` como valor del CHECK, no como substring de `bot_waypoints`. */
    const admits = (definition, value) => definition.includes(`'${value}'`);

    const assertPost008 = (row, when) => {
      assert.deepEqual(
        {
          bots: row.bots,
          bot_waypoints: row.bot_waypoints,
          presence_anchors: row.presence_anchors,
          bot_zone_key: row.bot_zone_key,
          anchor: row.anchor,
        },
        { bots: false, bot_waypoints: false, presence_anchors: false, bot_zone_key: false, anchor: false },
        when,
      );
      for (const [name, definition] of [
        ['profiles', row.profiles_check],
        ['sessions', row.sessions_check],
      ]) {
        assert.equal(admits(definition, 'bot'), false, `${when}: ${name} todavía admite 'bot'`);
      }
      assert.equal(admits(row.events_check, 'profile.moved'), false, when);
      assert.equal(admits(row.events_check, 'typing.started'), false, when);
      assert.equal(admits(row.events_check, 'profile.presence'), true, when);
      assert.equal(admits(row.events_check, 'message.created'), true, when);
      assert.equal(admits(row.profiles_check, 'human'), true, when);
      assert.equal(admits(row.profiles_check, 'guest'), true, when);
    };

    const assertPost007 = (row, when) => {
      assert.deepEqual(
        {
          bots: row.bots,
          bot_waypoints: row.bot_waypoints,
          presence_anchors: row.presence_anchors,
          bot_zone_key: row.bot_zone_key,
          anchor: row.anchor,
        },
        { bots: true, bot_waypoints: true, presence_anchors: true, bot_zone_key: true, anchor: true },
        when,
      );
      for (const [name, definition] of [
        ['profiles', row.profiles_check],
        ['sessions', row.sessions_check],
      ]) {
        assert.equal(admits(definition, 'bot'), true, `${when}: ${name} no restauró 'bot'`);
      }
      assert.equal(admits(row.events_check, 'profile.moved'), true, when);
      assert.equal(admits(row.events_check, 'typing.started'), true, when);
    };

    await withDb(async (client) => {
      await client.query('BEGIN');
      try {
        assertPost008(await shape(client), 'la 008 está aplicada en la base viva');

        await client.query(down);
        assertPost007(await shape(client), 'el down recrea la estructura post-007 vacía');

        // El bug que este gate previene: `ALTER TABLE bots` sin la tabla.
        await client.query(down004);
        const afterBotsDown = await shape(client);
        assert.equal(afterBotsDown.presence_anchors, false, '004.down se lleva la vista');
        assert.equal(afterBotsDown.anchor, false, '004.down se lleva la columna del ancla');

        await client.query(up);
        assertPost008(await shape(client), 'el up vuelve a dejar el esquema post-008');
      } finally {
        await client.query('ROLLBACK');
      }
    });
  });

  test('la base recuerda qué seed se aplicó', async () => {
    const manifest = await seedManifest();
    const { rows } = await withDb((client) =>
      client.query("SELECT key, value FROM demo_meta WHERE key IN ('seed_id', 'contract_id') ORDER BY key"),
    );
    const meta = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    assert.equal(meta.contract_id, manifest.contractId, 'la base corrió el contrato vigente');
    assert.equal(meta.seed_id, manifest.seedId, 'la base corrió el seed vigente');
  });
});
