import { Inject, Injectable, Logger } from '@nestjs/common';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env';
import { PG_POOL } from '../db/database.module';
import type { SourceType } from '../auth/session.types';

/** Fila de `profiles` tal como vuelve de SQL. Es la lista blanca de lo que se
 * puede proyectar: la geometría de las zonas no entra en este SELECT ni por
 * casualidad.
 *
 * `in_use` no es una columna: lo calcula el `EXISTS` del SELECT contra
 * `sessions`. Es lo único de esta fila que es estado y no catálogo. */
export interface ProfileRow {
  profile_id: string;
  region_key: string;
  demo_slot: number | null;
  source_type: SourceType;
  nickname: string;
  initials: string;
  intention: string;
  seeks: string[];
  offers: string[];
  gender: string;
  verified: boolean;
  online: boolean;
  in_use: boolean;
  distance_m: number;
  bearing_deg: number;
  photo_id: string;
  instagram_handle: string;
  status_key: string;
  bio_key: string;
  photo_url: string | null;
  status_text: string | null;
  bio_text: string | null;
}

/** `ProfileSummary` de `contract/schemas/profile.yaml`: 18 campos, ni uno más. */
export interface ProfileSummary {
  readonly profileId: string;
  readonly regionKey: string;
  readonly demoSlot: number | null;
  readonly sourceType: SourceType;
  readonly nickname: string;
  readonly initials: string;
  readonly intention: string;
  readonly seeks: readonly string[];
  readonly offers: readonly string[];
  readonly gender: string;
  readonly verified: boolean;
  readonly online: boolean;
  readonly inUse: boolean;
  readonly distanceM: number;
  readonly bearingDeg: number;
  readonly photoId: string;
  readonly instagramHandle: string;
  readonly statusKey: string;
  readonly bioKey: string;
  readonly photoUrl?: string;
  readonly statusText?: string;
  readonly bioText?: string;
}

/**
 * `SelfProfile` de `contract/schemas/profile.yaml`: trece campos, ni uno más.
 *
 * No lleva `distanceM`/`bearingDeg` (no hay distancia a sí mismo), `online` (la
 * sesión está viva por construcción), `inUse` (es la propia), `verified` ni
 * `bioKey`. `statusText`/`bioText` son opcionales: solo viajan si una cuenta
 * real los cargó.
 */
export interface SelfProfile {
  readonly profileId: string;
  readonly regionKey: string;
  readonly demoSlot: number | null;
  readonly sourceType: SourceType;
  readonly nickname: string;
  readonly initials: string;
  readonly intention: string;
  readonly seeks: readonly string[];
  readonly offers: readonly string[];
  readonly gender: string;
  readonly photoId: string;
  readonly instagramHandle: string;
  readonly statusKey: string;
  readonly photoUrl?: string;
  readonly statusText?: string;
  readonly bioText?: string;
}

/** Fila de `profiles` para el perfil propio: la lista blanca de `SelfProfile`. */
interface SelfProfileRow {
  profile_id: string;
  region_key: string;
  demo_slot: number | null;
  source_type: SourceType;
  nickname: string;
  initials: string;
  intention: string;
  seeks: string[];
  offers: string[];
  gender: string;
  photo_id: string;
  instagram_handle: string;
  status_key: string;
  photo_url: string | null;
  status_text: string | null;
  bio_text: string | null;
}

export interface SelfProfileUpdate {
  readonly nickname?: string;
  readonly statusText?: string;
  readonly bioText?: string;
  readonly gender?: string;
  readonly seeks?: readonly string[];
  readonly offers?: readonly string[];
  readonly instagramHandle?: string;
  readonly completeOnboarding?: boolean;
}

export function toProfileSummary(row: ProfileRow): ProfileSummary {
  return {
    profileId: row.profile_id,
    regionKey: row.region_key,
    demoSlot: row.demo_slot,
    sourceType: row.source_type,
    nickname: row.nickname,
    initials: row.initials,
    intention: row.intention,
    seeks: row.seeks,
    offers: row.offers,
    gender: row.gender,
    verified: row.verified,
    online: row.online,
    inUse: row.in_use,
    distanceM: row.distance_m,
    bearingDeg: row.bearing_deg,
    photoId: row.photo_id,
    instagramHandle: row.instagram_handle,
    statusKey: row.status_key,
    bioKey: row.bio_key,
    ...(row.photo_url === null ? {} : { photoUrl: row.photo_url }),
    ...(row.status_text === null ? {} : { statusText: row.status_text }),
    ...(row.bio_text === null ? {} : { bioText: row.bio_text }),
  };
}

@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async listByRegion(regionKey: string): Promise<ProfileSummary[]> {
    const { rows } = await this.pool.query<ProfileRow>(
      `SELECT p.profile_id, p.region_key, p.demo_slot, p.source_type, p.nickname, p.initials,
              p.intention, p.seeks, p.offers, p.gender, p.verified, p.online, p.distance_m, p.bearing_deg,
              p.photo_id, p.instagram_handle, p.status_key, p.bio_key, p.photo_url,
              p.status_text, p.bio_text,
              -- inUse del contrato v0.2: la misma condicion que hace que un
              -- claim sobre este slot reciba 409. El índice único parcial
              -- (sessions_active_slot_key) garantiza a lo sumo una fila viva
              -- por slot, asi que el EXISTS no puede devolver media ocupacion.
              -- Una fila vencida sin revocar no cuenta como viva: el claim la
              -- revoca antes de reclamar el slot, asi que el cliente no ve
              -- "en uso" un slot que puede tomar.
              EXISTS (
                SELECT 1 FROM sessions s
                 WHERE s.region_key = p.region_key
                   AND s.demo_slot = p.demo_slot
                   AND s.revoked_at IS NULL
                   AND s.expires_at > now()
              ) AS in_use
         FROM profiles p
        WHERE p.region_key = $1
        ORDER BY p.demo_slot ASC`,
      [regionKey],
    );
    this.logger.debug(`perfiles region=${regionKey} filas=${rows.length}`);
    return rows.map(toProfileSummary);
  }

  /**
   * `GET /me` — el perfil de la propia sesión.
   *
   * Devuelve `undefined` cuando no hay fila: un invitado (los 10 slots ocupados)
   * nunca tuvo perfil de catálogo y un seed regenerado puede haber borrado el que
   * la sesión reclamó. En los dos casos el controller responde `404
   * PROFILE_NOT_FOUND`: inventar un nickname para un invitado sería mentir sobre
   * quién es.
   */
  async findSelf(regionKey: string, profileId: string): Promise<SelfProfile | undefined> {
    const { rows } = await this.pool.query<SelfProfileRow>(
      `SELECT p.profile_id, p.region_key, p.demo_slot, p.source_type, p.nickname,
              p.initials, p.intention, p.seeks, p.offers, p.gender,
              p.photo_id, p.instagram_handle, p.status_key, p.photo_url, p.status_text, p.bio_text
         FROM profiles p
        WHERE p.region_key = $1
          AND p.profile_id = $2`,
      [regionKey, profileId],
    );
    const row = rows[0];
    if (row === undefined) return undefined;
    return {
      profileId: row.profile_id,
      regionKey: row.region_key,
      demoSlot: row.demo_slot,
      sourceType: row.source_type,
      nickname: row.nickname,
      initials: row.initials,
      intention: row.intention,
      seeks: row.seeks,
      offers: row.offers,
      gender: row.gender,
      photoId: row.photo_id,
      instagramHandle: row.instagram_handle,
      statusKey: row.status_key,
      ...(row.photo_url === null ? {} : { photoUrl: row.photo_url }),
      ...(row.status_text === null ? {} : { statusText: row.status_text }),
      ...(row.bio_text === null ? {} : { bioText: row.bio_text }),
    };
  }

  /**
   * `DELETE /me`: borra la cuenta y su perfil. Devuelve `false` cuando la
   * sesión no tiene cuenta (demo/invitado): no hay nada que borrar.
   *
   * Revoca las sesiones antes de borrar para que un token en vuelo no siga
   * sirviendo; el perfil desaparece de discovery porque la fila ya no existe.
   */
  async deleteAccount(regionKey: string, profileId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ account_id: string | null }>(
        `SELECT account_id
           FROM profiles
          WHERE region_key = $1 AND profile_id = $2
          FOR UPDATE`,
        [regionKey, profileId],
      );
      const accountId = rows[0]?.account_id ?? null;
      if (accountId === null) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(
        `UPDATE sessions
            SET revoked_at = now()
          WHERE account_id = $1 AND revoked_at IS NULL`,
        [accountId],
      );
      // Las fotos subidas se borran con la cuenta: primero los archivos y
      // después las filas. No son parte de la identidad del perfil.
      const media = await client.query<{ key: string }>(
        'SELECT key FROM media WHERE account_id = $1',
        [accountId],
      );
      for (const row of media.rows) {
        try {
          unlinkSync(join(this.config.mediaDir, row.key));
        } catch {
          // El archivo ya no existe: no es un error de borrado de cuenta.
        }
      }
      await client.query('DELETE FROM media WHERE account_id = $1', [accountId]);
      await client.query('DELETE FROM profiles WHERE account_id = $1', [accountId]);
      await client.query('DELETE FROM accounts WHERE account_id = $1', [accountId]);
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * `PATCH /me`: actualiza solo los campos nombrados. `completeOnboarding: true`
   * baja la bandera que mantiene el perfil fuera de discovery; `false` no la
   * vuelve a subir (un PATCH no puede despublicar por accidente).
   */
  async updateSelf(
    regionKey: string,
    profileId: string,
    patch: SelfProfileUpdate,
  ): Promise<SelfProfile | undefined> {
    const sets: string[] = [];
    const values: unknown[] = [];
    let index = 1;

    if (patch.nickname !== undefined) {
      sets.push(`nickname = $${index++}`, `initials = $${index++}`);
      values.push(patch.nickname, initialsOf(patch.nickname));
    }
    if (patch.statusText !== undefined) {
      sets.push(`status_text = $${index++}`);
      values.push(patch.statusText);
    }
    if (patch.bioText !== undefined) {
      sets.push(`bio_text = $${index++}`);
      values.push(patch.bioText);
    }
    if (patch.gender !== undefined) {
      sets.push(`gender = $${index++}`);
      values.push(patch.gender);
    }
    if (patch.seeks !== undefined) {
      sets.push(`seeks = $${index++}`);
      values.push(patch.seeks);
    }
    if (patch.offers !== undefined) {
      sets.push(`offers = $${index++}`);
      values.push(patch.offers);
    }
    if (patch.instagramHandle !== undefined) {
      sets.push(`instagram_handle = $${index++}`);
      values.push(patch.instagramHandle);
    }
    if (patch.completeOnboarding === true) {
      sets.push('onboarding_pending = false');
    }

    sets.push('updated_at = now()');
    values.push(regionKey, profileId);
    const { rowCount } = await this.pool.query(
      `UPDATE profiles
          SET ${sets.join(', ')}
        WHERE region_key = $${index++}
          AND profile_id = $${index}`,
      values,
    );
    if (rowCount === 0) return undefined;
    return this.findSelf(regionKey, profileId);
  }
}

/** Dos iniciales en mayúscula; misma regla que el alta de cuenta. */
function initialsOf(nickname: string): string {
  const letters = nickname
    .split(/\s+/)
    .map((part) => part.replace(/[^\p{L}]/gu, ''))
    .filter((part) => part !== '')
    .map((part) => part[0]?.toUpperCase() ?? '');
  const initials = letters.slice(0, 2).join('');
  return initials.length === 2 ? initials : 'NB';
}
