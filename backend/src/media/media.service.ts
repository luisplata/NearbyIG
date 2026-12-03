import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Pool } from 'pg';
import sharp from 'sharp';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env';
import { AppProblemError } from '../common/problem';
import { validationFailed } from '../common/validation';
import { PG_POOL } from '../db/database.module';
import { ProfilesService, type SelfProfile } from '../profiles/profiles.service';
import type { AuthContext } from '../auth/session.types';


/** Clave de archivo segura: uuid + extensión. Impide path traversal al servir. */
export const MEDIA_KEY_PATTERN = /^[a-z0-9-]+\.(jpg|png|webp)$/;

/**
 * Fotos de perfil: subida, redimensionado y borrado. El archivo vive en
 * `config.mediaDir` (volumen montado), la fila en `media`.
 */
@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly profiles: ProfilesService,
  ) {}

  async upload(session: AuthContext, image: Buffer): Promise<SelfProfile> {
    if (session.accountId == null) {
      throw new AppProblemError(
        'PROFILE_NOT_FOUND',
        'La sesión no tiene cuenta: no hay perfil al que ponerle foto.',
      );
    }
    if (image.length === 0) {
      throw validationFailed('la imagen está vacía.');
    }
    if (image.length > this.config.mediaMaxBytes) {
      throw validationFailed('imagen demasiado grande (máximo 5 MB).');
    }

    const { rows } = await this.pool.query<{ account_id: string | null }>(
      'SELECT account_id FROM profiles WHERE region_key = $1 AND profile_id = $2',
      [session.regionKey, session.profileId],
    );
    const owner = rows[0]?.account_id ?? null;
    if (owner !== session.accountId) {
      throw new AppProblemError('PROFILE_NOT_FOUND', 'El perfil de la sesión no pertenece a esta cuenta.');
    }

    // Redimensiona a un cuadrado de 512 y comprime a jpeg. `rotate()` respeta el
    // EXIF para no guardar fotos giradas. Si `sharp` no lo puede leer, no es una
    // imagen y la subida es 422.
    let buffer: Buffer;
    try {
      buffer = await sharp(image).rotate().resize(512, 512, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      throw validationFailed('el archivo no es una imagen válida.');
    }
    const key = `${randomUUID()}.jpg`;
    mkdirSync(this.config.mediaDir, { recursive: true });
    await writeFile(join(this.config.mediaDir, key), buffer);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Reemplazo: se borran las fotos anteriores de esta cuenta.
      const previous = await client.query<{ key: string }>(
        'SELECT key FROM media WHERE account_id = $1',
        [session.accountId],
      );
      for (const row of previous.rows) {
        try {
          await unlink(join(this.config.mediaDir, row.key));
        } catch {
          // El archivo ya no estaba: no es un error.
        }
      }
      await client.query('DELETE FROM media WHERE account_id = $1', [session.accountId]);
      await client.query(
        'INSERT INTO media (account_id, key, mime, size) VALUES ($1, $2, $3, $4)',
        [session.accountId, key, 'image/jpeg', buffer.length],
      );
      await client.query(
        `UPDATE profiles
            SET photo_url = $2, updated_at = now()
          WHERE account_id = $1`,
        [session.accountId, `/media/${key}`],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    this.logger.debug(`foto subida account=${session.accountId} key=${key}`);
    const self = await this.profiles.findSelf(session.regionKey, session.profileId);
    if (self === undefined) {
      throw new AppProblemError('PROFILE_NOT_FOUND', 'El perfil ya no existe después de subir la foto.');
    }
    return self;
  }

  /** Ruta absoluta del archivo, o `null` si la clave no es válida. */
  filePath(key: string): string | null {
    if (!MEDIA_KEY_PATTERN.test(key)) return null;
    return join(this.config.mediaDir, key);
  }

  hasFile(path: string): boolean {
    return existsSync(path);
  }
}
