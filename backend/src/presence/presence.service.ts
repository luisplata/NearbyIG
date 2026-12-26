import { Inject, Injectable, Logger } from '@nestjs/common';
import { Pool } from 'pg';
import type { AuthContext } from '../auth/session.types';
import { AppProblemError } from '../common/problem';
import {
  asOptionalRecord,
  isRecord,
  rejectUnknownKeys,
  requiredNumber,
  validationFailed,
} from '../common/validation';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env';
import { PG_POOL } from '../db/database.module';
import { EventsService } from '../events/events.service';
import type { PresenceState, PresenceUpdate, Visibility } from './presence.types';

const ZONE_KEY_PATTERN = /^[a-z][a-z0-9-]*$/;

/**
 * `visibility` del body (v0.5): opcional, `visible` o `ghost`.
 *
 * Ausente es `null` y **no** `'visible'`: el contrato dice que omitirla conserva
 * la vigente, así el heartbeat de posición (cada pocos segundos) no puede sacar a
 * alguien de ghost por no repetir el campo. `null` también es lo que el SQL usa
 * para "dejá la que estaba" (`coalesce($7, presence.visibility)`).
 */
function parseVisibility(record: Record<string, unknown>): Visibility | null {
  const value = record['visibility'];
  if (value === undefined) return null;
  if (value !== 'visible' && value !== 'ghost') {
    throw validationFailed('visibility debe ser "visible" o "ghost".');
  }
  return value as Visibility;
}

/**
 * Predicado de presencia viva (`TTL` de 12 s).
 *
 * **Decisión: filtro de lectura, no barrido.** `expires_at` es la única
 * autoridad y toda consulta que cuente presencias agrega esta condición. No hay
 * cron ni job de limpieza porque:
 *
 *   1. el filtro es exacto en el instante de leer; un barrido siempre llega
 *      tarde (una presencia vencida seguiría contando hasta la próxima pasada);
 *   2. la tabla tiene a lo sumo una fila por sesión viva (≤ 20 humanos en la
 *      demo), así que no hay nada que compactar;
 *   3. la fila se reusa por upsert en el siguiente `PUT` y se borra en cascada
 *      cuando la sesión se cierra o se resetea, así que tampoco crece sin
 *      control.
 *
 * Cuando llegue Sprint 5 (reset y ghost) el barrido puede sumarse como red de
 * seguridad, pero no es lo que define si una presencia está viva.
 */
const LIVE_PRESENCE = 'expires_at > now()';

/**
 * Redondeo a 6 decimales, como pide el contrato.
 *
 * Los vértices de `contract/catalog/zones.json` vienen con 6 decimales y
 * `ST_Covers` es exacto: redondear el punto antes de evaluar hace que dos
 * pedidos con "el mismo" punto (el navegador manda 15 decimales ruidosos) caigan
 * siempre en la misma zona, y que el borde no dependa del ruido del GPS.
 */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * `PresenceUpdate` del contrato: **exactamente uno** de `point` o
 * `demoZoneKey`.
 *
 * Los errores de forma son `VALIDATION_FAILED` (422). `ZONE_UNKNOWN` no se
 * decide acá: una `demoZoneKey` bien formada que no está en el catálogo de la
 * región es estado, y lo resuelve el service contra `zones`.
 */
function parsePresenceUpdate(body: unknown): PresenceUpdate {
  const record = asOptionalRecord(body);
  rejectUnknownKeys(record, ['point', 'demoZoneKey', 'visibility']);
  const visibility = parseVisibility(record);

  const hasPoint = record['point'] !== undefined;
  const hasZone = record['demoZoneKey'] !== undefined;
  if (hasPoint === hasZone) {
    throw validationFailed(
      'El body tiene que traer exactamente uno de `point` o `demoZoneKey`: ni los dos ni ninguno.',
    );
  }

  if (hasZone) {
    const demoZoneKey = record['demoZoneKey'];
    if (typeof demoZoneKey !== 'string' || !ZONE_KEY_PATTERN.test(demoZoneKey)) {
      throw validationFailed('demoZoneKey debe cumplir ^[a-z][a-z0-9-]*$ (por ejemplo "cdmx").');
    }
    return { kind: 'zone', demoZoneKey, visibility };
  }

  const point = record['point'];
  if (!isRecord(point)) throw validationFailed('point debe ser un objeto { lat, lng }.');
  rejectUnknownKeys(point, ['lat', 'lng']);
  // El orden importa sólo para el mensaje: `lat` primero es como se lee un punto.
  const lat = requiredNumber(point, 'lat', -90, 90);
  const lng = requiredNumber(point, 'lng', -180, 180);
  return { kind: 'point', lat: round6(lat), lng: round6(lng), visibility };
}

interface PresenceRow {
  region_key: string;
  zone_key: string | null;
  visibility: Visibility;
  prior_live: boolean;
  prior_visibility: Visibility | null;
}

/**
 * Presencia de la sesión: registrar (`PUT`) y apagar (`DELETE`).
 *
 * La región **nunca** viene del body: es la de la sesión. Eso hace que un punto
 * de otra región no pueda mudar la presencia de región por la puerta de atrás;
 * cae en el fallback (`zoneKey: null`, `fallbackRequired: true`) y el cliente
 * ofrece el selector de zona demo, que es lo que pide el plan ("movimiento fuera
 * de la región → fallback a zona demo, sin logout").
 *
 * No hay lectura de presencia en este batch: `GET /discovery` (Sprint 3) es el
 * consumidor, y ya tiene el predicado de TTL listo en `LIVE_PRESENCE`.
 */
@Injectable()
export class PresenceService {
  private readonly logger = new Logger(PresenceService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly events: EventsService,
  ) {}

  /**
   * `PUT /presence` → 200 `PresenceState`.
   *
   * Un segundo `PUT` **reemplaza** la presencia anterior (upsert por
   * `session_id`): una sesión tiene una sola presencia viva, y es lo que evita
   * el estado duplicado cuando el navegador se mueve.
   *
   * **Ghost (v0.5).** `visibility: ghost` deja la fila viva y con la posición
   * que el cliente mandó; lo que cambia es el filtro de lectura de los demás
   * (discovery, stream, pings). Apagar todo es `DELETE /presence`, no ghost.
   *
   * Omitir `visibility` conserva la vigente (`coalesce($7, presence.visibility)`),
   * así el heartbeat de posición del cliente no saca a nadie de ghost.
   */
  async update(session: AuthContext, body: unknown): Promise<PresenceState> {
    const update = parsePresenceUpdate(body);

    // Una cuenta real no tiene zona demo: su presencia sale de un punto GPS.
    // El chequeo vive en el server porque la UI no es una autoridad.
    if (session.accountId != null && update.kind === 'zone') {
      throw new AppProblemError(
        'LOCATION_REQUIRED',
        'Una cuenta real sólo registra presencia con `point`; `demoZoneKey` es para la demo.',
      );
    }

    /**
     * Una cuenta se crea en una región por defecto (`mx`) y su GPS puede caer
     * en la otra. A diferencia de la demo, la cuenta **se muda**: se mueven su
     * perfil y su sesión a la región del punto, no se abre un slot nuevo ni se
     * inventa una zona. La demo conserva la regla vieja (cambiar de región =
     * sesión nueva) porque su identidad es el slot.
     */
    let auth = session;
    if (update.kind === 'point' && session.accountId != null) {
      const regionKey = await this.regionForPoint(update.lat, update.lng);
      if (regionKey !== null && regionKey !== session.regionKey) {
        await this.moveAccountRegion(session, regionKey);
        auth = { ...session, regionKey };
      }
    }

    // `404 PROFILE_NOT_FOUND` del contrato: la sesión es válida pero su perfil
    // ya no está en el catálogo (se regeneró el seed debajo). Un invitado no
    // está en `profiles` por diseño, así que el chequeo no lo alcanza.
    await this.assertProfileInCatalog(auth);

    const zoneKey =
      update.kind === 'zone'
        ? await this.requireZone(auth.regionKey, update.demoZoneKey)
        : await this.deriveZone(auth.regionKey, update.lat, update.lng);

    const lng = update.kind === 'point' ? update.lng : null;
    const lat = update.kind === 'point' ? update.lat : null;

    // `ST_MakePoint` es strict: con `lng`/`lat` NULL devuelve NULL, así que el
    // mismo INSERT sirve para los dos caminos y la columna queda NULL cuando la
    // sesión eligió una zona demo (no hubo coordenada que guardar).
    //
    // `prior` y `upserted` van en la misma sentencia para saber, sin una segunda
    // consulta ni una carrera, si la presencia **ya estaba viva**: sólo una
    // transición a online emite `profile.presence`. Mover el punto de una
    // presencia viva no es un cambio de estado.
    // `$7` es `null` cuando el body no trae `visibility`: en el INSERT cae al
    // default (`visible`) y en el UPDATE conserva la fila. La misma sentencia
    // resuelve las dos cosas, sin una lectura previa ni una carrera.
    const { rows } = await this.pool.query<PresenceRow>(
      `WITH prior AS (
         SELECT (expires_at > now()) AS live, visibility
           FROM presence
          WHERE session_id = $1
       ), upserted AS (
         INSERT INTO presence (session_id, region_key, zone_key, point, expires_at, visibility)
         VALUES ($1, $2, $3,
                 ST_SetSRID(ST_MakePoint($4, $5), 4326),
                 now() + make_interval(secs => $6::int),
                 coalesce($7::text, 'visible'))
         ON CONFLICT (session_id) DO UPDATE
            SET region_key = EXCLUDED.region_key,
                zone_key   = EXCLUDED.zone_key,
                point      = EXCLUDED.point,
                expires_at = EXCLUDED.expires_at,
                visibility = coalesce($7::text, presence.visibility)
         RETURNING region_key, zone_key, visibility
       )
       SELECT u.region_key, u.zone_key, u.visibility,
              coalesce((SELECT live FROM prior), false) AS prior_live,
              (SELECT visibility FROM prior) AS prior_visibility
         FROM upserted u`,
      [
        auth.sessionId,
        auth.regionKey,
        zoneKey,
        lng,
        lat,
        this.config.presenceTtlSeconds,
        update.visibility,
      ],
    );

    const row = rows[0];
    if (row === undefined) throw new Error('INSERT de presencia sin RETURNING');

    // El evento de presencia es del humano, no de la zona. Se emite sólo en un
    // cambio de visibilidad **observable por los demás**:
    //
    //   visible → visible : nada (mover el punto no es un cambio de estado)
    //   ghost   → visible : online:true (reaparece)
    //   visible → ghost   : online:false (desaparece, pero sigue online)
    //   ghost   → ghost   : nada (ni un aviso de que existe)
    //   (sin fila viva) → ghost : nada: avisar "online" de un fantasma es
    //                             justo la fuga que ghost evita
    //
    // `online:false` de un ghost es la forma de que el radar de los demás lo
    // saque sin revelar que sigue conectado. El filter de `readRows` deja pasar
    // siempre los `online:false` para que ese aviso llegue aunque el sujeto ya
    // no esté en `visibleSubjects`.
    const wasVisible = row.prior_live && row.prior_visibility === 'visible';
    const isVisible = row.visibility === 'visible';
    if (isVisible && !wasVisible) {
      await this.events.append(row.region_key, 'profile.presence', {
        profileId: auth.profileId,
        online: true,
      });
    } else if (!isVisible && wasVisible) {
      await this.events.append(row.region_key, 'profile.presence', {
        profileId: auth.profileId,
        online: false,
      });
    }

    // El fallback (`fallbackRequired: true`) es sólo del flujo demo/invitado
    // cuando el punto cae fuera de todo polígono. Una cuenta real fuera del
    // catálogo queda con `zoneKey: null` pero sin fallback: no tiene selector
    // de zona demo y su presencia se descubre con el punto guardado.
    const fallbackRequired = row.zone_key === null && session.accountId == null;

    // Sin coordenadas en el log: sólo la proyección (región, zona, fallback).
    this.logger.log(
      `presencia registrada region=${row.region_key} zone=${row.zone_key ?? 'none'} fallback=${fallbackRequired} visibility=${row.visibility}`,
    );

    return {
      profileId: auth.profileId,
      regionKey: row.region_key,
      zoneKey: row.zone_key,
      online: true,
      visibility: row.visibility,
      fallbackRequired,
    };
  }

  /**
   * `DELETE /presence` → 204, o 409 `PRESENCE_STALE` si no había presencia viva.
   *
   * Idempotente **en el resultado** (nunca deja una presencia a medio apagar y
   * llamarlo dos veces no crea nada), no en el status: el contrato distingue
   * "apagué mi presencia" de "no había nada que apagar" justamente para que el
   * cliente no invente una sesión nueva por un 204 fantasma.
   *
   * La fila vencida no se borra acá: no cuenta como presencia (el filtro es
   * `expires_at > now()`) y el siguiente `PUT` la reusa por upsert.
   */
  async clear(session: AuthContext): Promise<void> {
    const { rows, rowCount } = await this.pool.query<{ region_key: string }>(
      `DELETE FROM presence
        WHERE session_id = $1
          AND ${LIVE_PRESENCE}
        RETURNING region_key`,
      [session.sessionId],
    );

    if ((rowCount ?? 0) === 0) {
      throw new AppProblemError(
        'PRESENCE_STALE',
        `La sesión no tiene presencia viva en ${session.regionKey}: nunca se registró, ya se apagó o venció.`,
      );
    }

    // Ghost/pausa: sin presencia, el perfil deja de existir para los demás. La
    // lectura ya lo filtra por la ausencia de presencia viva (efecto inmediato).
    await this.events.append(rows[0]?.region_key ?? session.regionKey, 'profile.presence', {
      profileId: session.profileId,
      online: false,
    });

    this.logger.log(`presencia apagada region=${session.regionKey}`);
  }

  /** `404 PROFILE_NOT_FOUND` para una sesión humana cuyo perfil ya no existe. */
  /** Región del punto, buscando en **todas** las zonas. `null` si no cae en ninguna. */
  private async regionForPoint(lat: number, lng: number): Promise<string | null> {
    const { rows } = await this.pool.query<{ region_key: string }>(
      `SELECT z.region_key
         FROM zones z
        WHERE ST_Covers(z.polygon, ST_SetSRID(ST_MakePoint($1, $2), 4326))
        ORDER BY z.region_key
        LIMIT 1`,
      [lng, lat],
    );
    return rows[0]?.region_key ?? null;
  }

  /**
   * Muda el perfil y la sesión de una cuenta a la región del GPS. Es una
   * transacción: si falla una parte, la cuenta no queda partida entre regiones.
   */
  private async moveAccountRegion(session: AuthContext, regionKey: string): Promise<void> {
    const accountId = session.accountId;
    if (accountId == null) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE profiles
            SET region_key = $2, updated_at = now()
          WHERE region_key = $1
            AND profile_id = $3
            AND account_id = $4`,
        [session.regionKey, regionKey, session.profileId, accountId],
      );
      await client.query(
        `UPDATE sessions
            SET region_key = $2
          WHERE session_id = $1
            AND account_id = $3`,
        [session.sessionId, regionKey, accountId],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async assertProfileInCatalog(session: AuthContext): Promise<void> {
    if (session.sourceType !== 'human') return;
    const { rowCount } = await this.pool.query(
      'SELECT 1 FROM profiles WHERE region_key = $1 AND profile_id = $2',
      [session.regionKey, session.profileId],
    );
    if ((rowCount ?? 0) === 0) {
      throw new AppProblemError(
        'PROFILE_NOT_FOUND',
        `El perfil de la sesión ya no está en el catálogo de ${session.regionKey}. Abrí una sesión nueva.`,
      );
    }
  }

  /**
   * `demoZoneKey` → `zoneKey`, o 422 `ZONE_UNKNOWN`.
   *
   * La zona de **otra** región es `ZONE_UNKNOWN` y no `REGION_MISMATCH`: para
   * esta sesión esa zona no es una opción del selector, es una clave que no
   * existe. El status es uno y el `Problem.code` es el discriminante.
   */
  private async requireZone(regionKey: string, demoZoneKey: string): Promise<string> {
    const { rows } = await this.pool.query<{ zone_key: string }>(
      'SELECT zone_key FROM zones WHERE region_key = $1 AND zone_key = $2',
      [regionKey, demoZoneKey],
    );
    const row = rows[0];
    if (row === undefined) {
      throw new AppProblemError(
        'ZONE_UNKNOWN',
        `La zona demo "${demoZoneKey}" no existe en la región ${regionKey}.`,
      );
    }
    return row.zone_key;
  }

  /**
   * Punto privado → `zoneKey` derivada, o `null` si no cae en ninguna zona.
   *
   * `ST_Covers` contra los polígonos **de la región de la sesión**. Una cuenta
   * real ya se mudó antes a la región de su punto (`regionForPoint` +
   * `moveAccountRegion`), así que acá deriva la zona de su región nueva. Una
   * sesión demo/invitado no se muda: si el punto cae en un polígono de la otra
   * región (Bogotá desde una sesión `mx`), el filtro por región lo deja afuera y
   * la respuesta queda en `zoneKey: null` con `fallbackRequired: true` (fallback
   * demo). En ambos casos la zona es `null` cuando el punto no cae en ninguna
   * zona del catálogo; el fallback (`true`) lo decide `update()` según la sesión:
   * sólo demo/invitado, nunca una cuenta real.
   *
   * `ST_MakePoint` toma (lng, lat): es el orden de las coordenadas en 4326 y el
   * mismo que usan los vértices posicionales del catálogo.
   */
  private async deriveZone(regionKey: string, lat: number, lng: number): Promise<string | null> {
    const { rows } = await this.pool.query<{ zone_key: string }>(
      `SELECT z.zone_key
         FROM zones z
        WHERE z.region_key = $1
          AND ST_Covers(z.polygon, ST_SetSRID(ST_MakePoint($2, $3), 4326))
        ORDER BY z.zone_key
        LIMIT 1`,
      [regionKey, lng, lat],
    );
    return rows[0]?.zone_key ?? null;
  }
}
