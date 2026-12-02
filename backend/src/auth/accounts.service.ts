import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env';
import { AppProblemError } from '../common/problem';
import {
  asOptionalRecord,
  parseRegionKey,
  rejectUnknownKeys,
  validationFailed,
} from '../common/validation';
import { PG_POOL } from '../db/database.module';
import { issueSessionToken } from './jwt';
import type { AccountSession } from './session.types';
import { GOOGLE_TOKEN_VERIFIER, type GoogleTokenVerifier } from './google-verifier';

interface AccountRow {
  account_id: string;
  deleted_at: Date | null;
}

interface AccountProfileRow {
  region_key: string;
  profile_id: string;
  onboarding_pending: boolean;
}

interface IssuedSession {
  session_id: string;
  token_id: string;
  expires_at: Date;
}

/**
 * Login real con Google, sobre el mismo motor de sesiones de la demo.
 *
 * **Qué NO hace.** No crea una tabla paralela de perfiles: la cuenta obtiene una
 * fila de `profiles` con `account_id` y `demo_slot = NULL`. Discovery, presencia,
 * pings y chat siguen consultando la misma tabla y las mismas reglas.
 *
 * **Onboarding.** El perfil nace con `onboarding_pending = true`, nickname de
 * Google y Busco/Ofrezco por defecto. Discovery lo excluye hasta que el cliente
 * complete `PATCH /me` y el server baje la bandera. Sin ese paso, el perfil no
 * se descubre solo: tener una cuenta no es estar disponible.
 */
@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(GOOGLE_TOKEN_VERIFIER) private readonly verifier: GoogleTokenVerifier,
  ) {}

  async loginWithGoogle(payload: unknown): Promise<AccountSession> {
    const body = asOptionalRecord(payload);
    rejectUnknownKeys(body, ['idToken', 'regionKey']);
    const idToken = body['idToken'];
    if (typeof idToken !== 'string' || idToken.trim() === '') {
      throw validationFailed('idToken es obligatorio y debe ser un string no vacío.');
    }
    const requestedRegion = parseRegionKey(body['regionKey'], { required: false });

    const identity = await this.verifier.verify(idToken.trim());

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const account = await this.upsertAccount(client, identity);
      if (account.deleted_at !== null) {
        throw new AppProblemError(
          'UNAUTHENTICATED',
          'Esta cuenta fue eliminada. No se puede iniciar sesión.',
        );
      }

      const regionKey = await this.resolveRegion(client, requestedRegion);
      const profile = await this.ensureProfile(client, account.account_id, regionKey, identity);
      const issued = await this.issueSession(client, account.account_id, profile);
      await client.query('COMMIT');

      const token = issueSessionToken(
        {
          sessionId: issued.session_id,
          regionKey: profile.region_key,
          profileId: profile.profile_id,
          demoSlot: null,
          sourceType: 'human',
          tokenId: issued.token_id,
          ttlSeconds: this.config.sessionTtlSeconds,
        },
        this.config.jwtSecret,
      );

      this.logger.debug(
        `login google account=${account.account_id} region=${profile.region_key} profile=${profile.profile_id}`,
      );

      return {
        token,
        expiresAt: issued.expires_at.toISOString(),
        regionKey: profile.region_key,
        profileId: profile.profile_id,
        demoSlot: null,
        sourceType: 'human',
        onboardingRequired: profile.onboarding_pending,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async upsertAccount(
    client: PoolClient,
    identity: {
      sub: string;
      email: string;
      emailVerified: boolean;
      name: string;
      picture: string | null;
    },
  ): Promise<AccountRow> {
    const { rows } = await client.query<AccountRow>(
      `INSERT INTO accounts (google_sub, email, email_verified, name, picture_url)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (google_sub) DO UPDATE
         SET email = EXCLUDED.email,
             email_verified = EXCLUDED.email_verified,
             name = EXCLUDED.name,
             picture_url = EXCLUDED.picture_url,
             updated_at = now()
       RETURNING account_id, deleted_at`,
      [identity.sub, identity.email, identity.emailVerified, identity.name, identity.picture],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('upsert de account sin RETURNING');
    return row;
  }

  private async resolveRegion(client: PoolClient, requested: string | undefined): Promise<string> {
    const candidate = requested ?? this.config.defaultRegionKey;
    const { rows } = await client.query<{ region_key: string }>(
      'SELECT region_key FROM regions WHERE region_key = $1',
      [candidate],
    );
    const row = rows[0];
    if (row === undefined) {
      throw new AppProblemError(
        'REGION_UNAVAILABLE',
        `La región "${candidate}" no existe en el catálogo.`,
      );
    }
    return row.region_key;
  }

  private async ensureProfile(
    client: PoolClient,
    accountId: string,
    regionKey: string,
    identity: { name: string; email: string; picture: string | null },
  ): Promise<AccountProfileRow> {
    const existing = await client.query<AccountProfileRow>(
      'SELECT region_key, profile_id, onboarding_pending FROM profiles WHERE account_id = $1',
      [accountId],
    );
    const row = existing.rows[0];
    if (row !== undefined) {
      // Cuentas creadas antes de photoUrl: completar el avatar de Google una
      // vez. COALESCE respeta una foto propia si algún día se sube.
      if (identity.picture !== null) {
        await client.query(
          `UPDATE profiles
              SET photo_url = COALESCE(photo_url, $2), updated_at = now()
            WHERE account_id = $1`,
          [accountId, identity.picture],
        );
      }
      return row;
    }

    const nickname = displayName(identity.name, identity.email);
    const { rows } = await client.query<AccountProfileRow>(
      `INSERT INTO profiles (
         region_key, profile_id, demo_slot, source_type, nickname, initials, intention,
         seeks, offers, gender, verified, online, distance_m, bearing_deg,
         photo_id, instagram_handle, status_key, bio_key, photo_url, account_id, onboarding_pending
       )
       VALUES ($1, $2, NULL, 'human', $3, $4, 'networking',
               ARRAY['coffee'], ARRAY['design'], 'nonbinary', false, false, 1000, 0,
               'ph01', 'nearby.user', 'status.p02', 'bio.p02', $5, $6, true)
       ON CONFLICT (account_id) DO NOTHING
       RETURNING region_key, profile_id, onboarding_pending`,
      [regionKey, profileIdFor(), nickname, initialsOf(nickname), identity.picture, accountId],
    );
    const created = rows[0];
    if (created !== undefined) return created;

    // Carrera benigna: otra request creó el perfil entre el SELECT y el INSERT.
    const retry = await client.query<AccountProfileRow>(
      'SELECT region_key, profile_id, onboarding_pending FROM profiles WHERE account_id = $1',
      [accountId],
    );
    const winner = retry.rows[0];
    if (winner === undefined) throw new Error('perfil de cuenta no encontrado después del INSERT');
    return winner;
  }

  private async issueSession(
    client: PoolClient,
    accountId: string,
    profile: AccountProfileRow,
  ): Promise<IssuedSession> {
    const tokenId = randomUUID();
    const expiresAt = new Date(Date.now() + this.config.sessionTtlSeconds * 1000);
    const { rows } = await client.query<IssuedSession>(
      `INSERT INTO sessions (
         region_key, profile_id, demo_slot, source_type, token_id, expires_at, account_id
       )
       VALUES ($1, $2, NULL, 'human', $3, $4, $5)
       RETURNING session_id, token_id, expires_at`,
      [profile.region_key, profile.profile_id, tokenId, expiresAt, accountId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error('INSERT de sesión de cuenta sin RETURNING');
    return row;
  }
}

/** Nickname visible: nombre de Google, o la parte local del email, o NearBy. */
function displayName(name: string, email: string): string {
  const fromName = name.trim().replace(/\s+/g, ' ');
  if (fromName !== '') return fromName.slice(0, 40);
  const fromEmail = email.split('@')[0]?.trim() ?? '';
  if (fromEmail !== '') return fromEmail.slice(0, 40);
  return 'NearBy';
}

/** Dos iniciales en mayúscula; si el nombre no tiene letras, `NB`. */
function initialsOf(nickname: string): string {
  const letters = nickname
    .split(/\s+/)
    .map((part) => part.replace(/[^\p{L}]/gu, ''))
    .filter((part) => part !== '')
    .map((part) => part[0]?.toUpperCase() ?? '');
  const initials = letters.slice(0, 2).join('');
  return initials.length === 2 ? initials : 'NB';
}

/** Id estable por cuenta. `parseProfileId` acepta minúsculas, dígitos y guiones. */
function profileIdFor(): string {
  return `acc-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}
