import { Body, Controller, Get, Header, HttpCode, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { createReadStream } from 'node:fs';
import { CurrentSession } from '../auth/current-session.decorator';
import { DemoSessionGuard } from '../auth/demo-session.guard';
import type { AuthContext } from '../auth/session.types';
import { asOptionalRecord, rejectUnknownKeys, validationFailed } from '../common/validation';
import type { SelfProfile } from '../profiles/profiles.service';
import { MediaService } from './media.service';

/**
 * Subida de foto (`POST /me/photo`) y servido público (`GET /media/:key`).
 *
 * El servido es **público** a propósito: la imagen se carga con un `<img>` que
 * no manda `Authorization`, y la clave es aleatoria (uuid) así que no es
 * adivinable. Sin auth, pero con cache inmutable: la URL cambia en cada subida.
 */
@Controller()
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('me/photo')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @UseGuards(DemoSessionGuard)
  upload(@Body() body: unknown, @CurrentSession() session: AuthContext): Promise<SelfProfile> {
    return this.media.upload(session, parsePhotoUpload(body));
  }

  @Get('media/:key')
  async serve(@Param('key') key: string, @Res() res: Response): Promise<void> {
    const path = this.media.filePath(key);
    if (path === null || !this.media.hasFile(path)) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    createReadStream(path).pipe(res);
  }
}


function parsePhotoUpload(body: unknown): Buffer {
  const record = asOptionalRecord(body);
  rejectUnknownKeys(record, ['data']);
  const data = record['data'];
  if (typeof data !== 'string' || data.trim() === '') {
    throw validationFailed('data es obligatorio (imagen en base64).');
  }
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length === 0) {
    throw validationFailed('data no es una imagen válida.');
  }
  return buffer;
}
