import { Inject, Injectable, Logger } from '@nestjs/common';
import { Pool } from 'pg';
import type { AuthContext } from '../auth/session.types';
import { RateLimiterService } from '../common/rate-limit.service';
import { validationFailed } from '../common/validation';
import { PG_POOL } from '../db/database.module';
import { toProfileSummary, type ProfileRow, type ProfileSummary } from '../profiles/profiles.service';
import type { DiscoveryFilters, DiscoveryResult } from './discovery.types';

/** Default del contrato: cubre la región entera. */
const DEFAULT_RADIUS_M = 5_000;
const MIN_RADIUS_M = 200;
const MAX_RADIUS_M = 5_000;

/**
 * Filas por respuesta. Es el `maxItems: 10` de `DiscoveryResult`, no un límite
 * de paginación: el contrato declara que una página es el resultado entero y no
 * hay cursor. El tope se aplica acá y corta por distancia.
 */
const PAGE_SIZE = 10;

/**
 * Banda del contrato para `distanceM` (`ProfileSummary.distanceM`, 200–5000).
 *
 * Se proyecta el entero medido a esa banda porque el schema congelado no tiene
 * otro lugar donde poner "a 30 m": el cliente valida contra 200–5000 y un valor
 * fuera de rango es un response inválido. El clamp es **monótono** (no
 * reordena) y el orden se calcula sobre la medida real, así que dos perfiles a
 * 30 m y 180 m quedan empatados en 200 y el desempate lo hace `profileId`.
 */
const CONTRACT_DISTANCE_MIN_M = 200;
const CONTRACT_DISTANCE_MAX_M = 5_000;

const INTENTIONS = ['networking', 'friendship', 'activities'] as const;
const GENDERS = ['female', 'male', 'nonbinary'] as const;

/**
 * `DI-12`: 2 consultas por segundo por perfil, con ráfaga.
 *
 * El cliente pide discovery cada 2–3 s (una sola pestaña), así que la tasa
 * sostenida nunca lo toca. La ráfaga de 60 cubre un arranque con varias
 * pestañas, un cambio de filtros en cadena y la suite de integración (que sondea
 * en `waitFor`): lo que se corta es un loop sostenido, no un pico. Con 2/s de
 * recarga, 60 tokens son 30 s de margen.
 */
const DISCOVERY_RATE_PER_SECOND = 2;
const DISCOVERY_RATE_BURST = 60;

/**
 * Un parámetro de query escalar. Repetido (`?radiusM=1&radiusM=2`) llega como
 * array: es un pedido ambiguo, no "el primero".
 */
function single(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw validationFailed(`${name} viene repetido: mandá un solo valor.`);
  }
  return value;
}

function parseRadius(raw: unknown): number {
  const value = single(raw, 'radiusM');
  if (value === undefined || value === '') return DEFAULT_RADIUS_M;
  // Sólo dígitos: `Number('1e3')` sería 1000 y `Number(' ')` sería 0, y un radio
  // que depende de cómo se escribió el número no es un radio.
  if (!/^[0-9]+$/.test(value)) {
    throw validationFailed(`radiusM debe ser un entero entre ${MIN_RADIUS_M} y ${MAX_RADIUS_M}.`);
  }
  const radiusM = Number(value);
  if (radiusM < MIN_RADIUS_M || radiusM > MAX_RADIUS_M) {
    // 422, no clamp: el contrato dice explícitamente que fuera de rango falla.
    throw validationFailed(`radiusM debe estar entre ${MIN_RADIUS_M} y ${MAX_RADIUS_M} metros.`);
  }
  return radiusM;
}

function parseEnum<T extends string>(raw: unknown, name: string, allowed: readonly T[]): T | undefined {
  const value = single(raw, name);
  if (value === undefined || value === '') return undefined;
  if (!allowed.includes(value as T)) {
    throw validationFailed(`${name} debe ser uno de: ${allowed.join(', ')}.`);
  }
  return value as T;
}

/**
 * `verified`/`online`. Sólo `true` filtra (el contrato lo dice así: "sólo
 * perfiles verificados **cuando es `true`**"), así que `false` y ausente son el
 * mismo caso: sin filtro. Un valor que no es `true`/`false` es 422 en vez de
 * "cualquier cosa truthy".
 */
function parseFlag(raw: unknown, name: string): boolean {
  const value = single(raw, name);
  if (value === undefined || value === '') return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw validationFailed(`${name} debe ser "true" o "false".`);
}

/**
 * `GET /discovery` — quién está cerca de la sesión.
 *
 * **Qué se ve.** Los humanos de la región con presencia viva (con zona derivada
 * o, si el observador es una cuenta real, también sin zona), menos el propio
 * perfil. No hay otra fuente de filas: una persona sola recibe `results: []`,
 * que es una respuesta válida del contrato, no un error.
 *
 * **Exclusiones, todas de lectura.**
 *
 * | Excluido | Cómo |
 * |---|---|
 * | el propio humano | `profile_id <> $2` |
 * | pausados / ghost | sin presencia viva **o** `visibility = 'ghost'` no hay fila visible |
 * | fuera de región | `region_key` de la sesión + guard de zona (ver abajo) |
 * | bloqueados | `blocks` en cualquier dirección (v0.5) |
 *
 * **Geometría: el frame es el observador, no el ancla de zona.** `distanceM` y
 * `bearingDeg` se miden desde la presencia de la sesión. El origen del radar es
 * el observador: su punto privado o, si eligió zona demo sin GPS, el ancla de esa
 * zona (no hay mejor origen para quien dijo "estoy en CDMX"). El sujeto, en
 * cambio, se ubica en su punto privado o —si también eligió zona demo— en el
 * ancla de **su** zona más su vector de catálogo (`distance_m`/`bearing_deg`),
 * que es la posición con la que el mock dibuja ese perfil: sin eso, dos personas
 * que eligen la misma zona caen en el mismo punto y el radar se aplana en el piso
 * de 200 m. Es la deuda de S2-B corregida en la proyección que el cliente usa
 * para el radar. El stream de eventos **no** se toca en esto: un log compartido y
 * append-only no puede llevar una medida por receptor sin guardar una coordenada
 * o romper el replay (detalle en README, "Frames de distancia").
 *
 * **Sin presencia viva no hay descubrimiento.** No es un error que el contrato
 * declare: si la sesión no está en el mapa, no tiene origen y la respuesta es
 * `results: []`. Ver sin ser visto es exactamente lo que un ghost no debe poder
 * hacer.
 *
 * **Nunca una coordenada.** El SELECT proyecta la lista blanca de
 * `ProfileSummary` y las dos medidas ya redondeadas; `geo` (el punto del
 * observador) y el punto del sujeto sólo existen dentro de la consulta.
 */
@Injectable()
export class DiscoveryService {
  private readonly logger = new Logger(DiscoveryService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly rateLimit: RateLimiterService,
  ) {}

  /**
   * `DiscoveryQuery` + `?`: valida y aplica defaults. Fuera de rango es 422.
   *
   * Los parámetros que no están en el contrato se **ignoran** (no son 422):
   * OpenAPI trata un query de más como ausente, y el resto de la API
   * (`/demo/profiles`, `/events/poll`) hace lo mismo. El body sí es estricto,
   * porque ahí `additionalProperties: false` es parte del contrato.
   */
  parseFilters(query: Record<string, unknown>): DiscoveryFilters {
    return {
      radiusM: parseRadius(query['radiusM']),
      intention: parseEnum(query['intention'], 'intention', INTENTIONS),
      gender: parseEnum(query['gender'], 'gender', GENDERS),
      verified: parseFlag(query['verified'], 'verified'),
      online: parseFlag(query['online'], 'online'),
    };
  }

  async list(session: AuthContext, filters: DiscoveryFilters): Promise<DiscoveryResult> {
    // El límite va por sesión y por clase de endpoint: es lo que impide que un
    // loop del cliente (o una pestaña rota) multe la base con ST_DWithin. La
    // consulta no usa el token para nada: `429` antes de tocar Postgres.
    this.rateLimit.assertWithin(
      `discovery:${session.sessionId}`,
      { capacity: DISCOVERY_RATE_BURST, refillPerSecond: DISCOVERY_RATE_PER_SECOND },
      `Superaste el tope de ${DISCOVERY_RATE_PER_SECOND} consultas de descubrimiento por segundo.`,
    );

    const { rows } = await this.pool.query<ProfileRow>(
      `WITH observer AS (
         -- Presencia viva de la sesión: el punto privado o, si eligió zona demo,
         -- el ancla de esa zona (donde el cliente la dibuja). Sin presencia viva
         -- no hay fila y el resto de la consulta no devuelve nada. account_id
         -- distingue observador cuenta real de demo/invitado (guard de abajo).
         SELECT coalesce(p.point, ST_PointOnSurface(z.polygon)) AS ref,
                p.region_key,
                obs.account_id
           FROM presence p
           JOIN sessions obs ON obs.session_id = p.session_id
           LEFT JOIN zones z
             ON z.region_key = p.region_key AND z.zone_key = p.zone_key
          WHERE p.session_id = $1
            AND p.expires_at > now()
       ), humans AS (
         SELECT p.profile_id, p.region_key, p.demo_slot, p.source_type,
                p.nickname, p.initials, p.intention, p.seeks, p.offers, p.gender, p.verified,
                p.photo_id, p.instagram_handle, p.status_key, p.bio_key, p.photo_url,
                p.status_text, p.bio_text,
                pos.point
           FROM profiles p
           -- Presencia viva del perfil, en su región. Un observador cuenta real
           -- ve también cuentas sin zona (fuera del catálogo, con punto); un
           -- observador demo/invitado sigue exigiendo zona: sin zona la presencia
           -- es un fallback demo y ese perfil no está "en la región" para él.
           JOIN LATERAL (
             SELECT coalesce(
                      pr.point,
                      -- Presencia de zona demo (el flujo sin GPS): el perfil está
                      -- donde la demo lo dibuja dentro de esa zona, que es el
                      -- ancla más su vector de catálogo (distance_m /
                      -- bearing_deg). Sin esto, todos los que eligen la misma
                      -- zona caen en el mismo punto y el radar queda en el piso
                      -- de 200 m: el vector autorado es el único dato de posición
                      -- que existe, y es con el que el mock pinta el radar.
                      ST_Project(
                        ST_PointOnSurface(z.polygon)::geography,
                        p.distance_m::float8,
                        radians(p.bearing_deg::float8)
                      )::geometry
                    ) AS point
               FROM presence pr
               JOIN sessions s ON s.session_id = pr.session_id
               LEFT JOIN zones z
                 ON z.region_key = pr.region_key AND z.zone_key = pr.zone_key
              WHERE pr.region_key = p.region_key
                AND s.profile_id = p.profile_id
                AND (
                  pr.zone_key IS NOT NULL
                  OR EXISTS (SELECT 1 FROM observer o WHERE o.account_id IS NOT NULL)
                )
                AND pr.expires_at > now()
                AND pr.visibility = 'visible'
                AND s.revoked_at IS NULL
                AND s.expires_at > now()
              ORDER BY pr.expires_at DESC, s.session_id
              LIMIT 1
           ) pos ON true
          WHERE p.region_key = (SELECT region_key FROM observer)
            AND p.source_type = 'human'
            AND p.onboarding_pending = false
            AND p.profile_id <> $2
            -- Bloqueo (v0.5): desaparece en las dos direcciones. El bloqueo
            -- ajeno es invisible para el bloqueado, pero el efecto no.
            AND NOT EXISTS (
              SELECT 1
                FROM blocks bl
               WHERE bl.region_key = p.region_key
                 AND (
                      (bl.blocker_profile_id = $2 AND bl.blocked_profile_id = p.profile_id)
                   OR (bl.blocker_profile_id = p.profile_id AND bl.blocked_profile_id = $2)
                 )
            )
       )
       SELECT r.profile_id, r.region_key, r.demo_slot, r.source_type,
              r.nickname, r.initials, r.intention, r.seeks, r.offers, r.gender, r.verified,
              r.photo_url, r.status_text, r.bio_text,
              -- Toda fila existe porque hay una presencia viva del perfil: lo
              -- visible está online por construcción.
              true AS online,
              EXISTS (
                SELECT 1
                  FROM sessions s2
                 WHERE s2.region_key = r.region_key
                   AND s2.demo_slot = r.demo_slot
                   AND s2.revoked_at IS NULL
                   AND s2.expires_at > now()
              ) AS in_use,
              -- Redondeo half-up al metro y al grado: el mismo par
              -- sesión↔perfil devuelve siempre el mismo entero. La banda del
              -- schema (200–5000) se aplica acá por proyección monótona, no por
              -- filtro: el orden ya se calculó sobre la medida real.
              least(${CONTRACT_DISTANCE_MAX_M}, greatest(${CONTRACT_DISTANCE_MIN_M}, round(m.distance_m::numeric)::int)) AS distance_m,
              -- coalesce a 0 porque dos puntos idénticos no tienen rumbo
              -- (ST_Azimuth devuelve NULL) y la fila tiene que seguir siendo
              -- válida: dos presencias en el ancla de la misma zona demo se ven
              -- a 200 m al norte, no con bearingDeg null.
              coalesce((((round(degrees(ST_Azimuth(o.ref, r.point))::numeric)::int % 360) + 360) % 360), 0) AS bearing_deg,
              r.photo_id, r.instagram_handle, r.status_key, r.bio_key
         FROM humans r
         CROSS JOIN observer o
         -- La medida vive en un LATERAL para calcularla una vez: filtra, ordena y
         -- se proyecta sobre el mismo número.
         CROSS JOIN LATERAL (
           SELECT ST_Distance(o.ref::geography, r.point::geography) AS distance_m
         ) m
        WHERE m.distance_m <= $3::int
          AND ($4::text IS NULL OR r.intention = $4::text)
          AND ($5::text IS NULL OR r.gender = $5::text)
          AND (NOT $6::boolean OR r.verified)
          -- online no entra en el WHERE: toda fila existe porque hay presencia
          -- viva, así que lo visible está online por construcción. Se valida
          -- igual en parseFilters (422 si no es true/false) y el contrato sólo
          -- filtra cuando es true.
        ORDER BY m.distance_m ASC, r.profile_id ASC
        LIMIT ${PAGE_SIZE}`,
      [
        session.sessionId,
        session.profileId,
        filters.radiusM,
        filters.intention ?? null,
        filters.gender ?? null,
        filters.verified,
      ],
    );

    // Sin coordenadas ni identificadores de sesión en el log: sólo el tamaño de
    // la página y los filtros que la achicaron.
    this.logger.debug(
      `discovery region=${session.regionKey} filas=${rows.length} radio=${filters.radiusM}`,
    );

    return { results: rows.map(toProfileSummary) };
  }
}
