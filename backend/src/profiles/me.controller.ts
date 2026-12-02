import { Body, Controller, Delete, Get, Header, HttpCode, Patch, UseGuards } from '@nestjs/common';
import { CurrentSession } from '../auth/current-session.decorator';
import { DemoSessionGuard } from '../auth/demo-session.guard';
import type { AuthContext } from '../auth/session.types';
import { AppProblemError } from '../common/problem';
import {
  asOptionalRecord,
  optionalString,
  rejectUnknownKeys,
  validationFailed,
} from '../common/validation';
import { isGender, isOffer, isSeek } from './profile-intents';
import { ProfilesService, type SelfProfile, type SelfProfileUpdate } from './profiles.service';

const UPDATE_FIELDS = [
  'nickname',
  'statusText',
  'bioText',
  'gender',
  'seeks',
  'offers',
  'instagramHandle',
  'completeOnboarding',
] as const;

/**
 * `GET /me` y `PATCH /me` — el perfil que encarna la sesión.
 *
 * El tab Perfil mostraba el `self` del dataset, que es el perfil equivocado en
 * cuanto alguien entra con otro slot. `GET` devuelve la fila del catálogo que la
 * sesión reclamó; `PATCH` edita el onboarding y el perfil real.
 *
 * **Un invitado no tiene perfil.** Cuando los 10 slots están ocupados la sesión
 * es de relleno y no hay fila de catálogo: `404 PROFILE_NOT_FOUND`, el mismo
 * código que un perfil borrado por un seed nuevo. La credencial sirve; el
 * recurso no está.
 *
 * `cache-control: no-store` porque "quién soy" depende del token: cachearlo en
 * un intermediario devolvería el perfil de otra sesión.
 */
@Controller('me')
@UseGuards(DemoSessionGuard)
export class MeController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  @Header('cache-control', 'no-store')
  async me(@CurrentSession() session: AuthContext): Promise<SelfProfile> {
    return this.requireSelf(session);
  }

  @Delete()
  @HttpCode(204)
  @Header('cache-control', 'no-store')
  async remove(@CurrentSession() session: AuthContext): Promise<void> {
    const deleted = await this.profiles.deleteAccount(session.regionKey, session.profileId);
    if (!deleted) throw profileNotFound();
  }

  @Patch()
  @Header('cache-control', 'no-store')
  async update(
    @CurrentSession() session: AuthContext,
    @Body() body: unknown,
  ): Promise<SelfProfile> {
    const patch = parseUpdate(body);
    const profile = await this.profiles.updateSelf(
      session.regionKey,
      session.profileId,
      patch,
    );
    if (profile === undefined) throw profileNotFound();
    return profile;
  }

  private async requireSelf(session: AuthContext): Promise<SelfProfile> {
    const profile = await this.profiles.findSelf(session.regionKey, session.profileId);
    if (profile === undefined) throw profileNotFound();
    return profile;
  }
}

function profileNotFound(): AppProblemError {
  return new AppProblemError(
    'PROFILE_NOT_FOUND',
    'La sesión actual no tiene perfil (invitado o perfil borrado por un seed nuevo).',
  );
}

/**
 * Valida el body de `PATCH /me` y lo convierte al update que entiende el
 * service. Un PATCH vacío es 422: no es un no-op silencioso.
 */
function parseUpdate(payload: unknown): SelfProfileUpdate {
  const body = asOptionalRecord(payload);
  rejectUnknownKeys(body, [...UPDATE_FIELDS]);
  if (Object.keys(body).length === 0) {
    throw validationFailed('PATCH /me necesita al menos un campo.');
  }

  const nickname = optionalString(body, 'nickname');
  if (nickname !== undefined) {
    const value = nickname.trim();
    if (value.length < 1 || value.length > 40) {
      throw validationFailed('nickname debe tener entre 1 y 40 caracteres.');
    }
  }

  const statusText = optionalString(body, 'statusText');
  if (statusText !== undefined && statusText.length > 80) {
    throw validationFailed('statusText no puede superar los 80 caracteres.');
  }

  const bioText = optionalString(body, 'bioText');
  if (bioText !== undefined && bioText.length > 280) {
    throw validationFailed('bioText no puede superar los 280 caracteres.');
  }

  const gender = optionalString(body, 'gender');
  if (gender !== undefined && !isGender(gender)) {
    throw validationFailed('gender no está en female, male, nonbinary.');
  }

  const seeks = parseList(body, 'seeks', isSeek);
  const offers = parseList(body, 'offers', isOffer);

  const instagramHandle = optionalString(body, 'instagramHandle');
  if (instagramHandle !== undefined && !/^[a-z0-9._]{3,30}$/.test(instagramHandle)) {
    throw validationFailed('instagramHandle no tiene la forma del catálogo (3-30, a-z, 0-9, ".", "_").');
  }

  const completeOnboarding = body['completeOnboarding'];
  if (completeOnboarding !== undefined && typeof completeOnboarding !== 'boolean') {
    throw validationFailed('completeOnboarding debe ser booleano.');
  }

  return {
    ...(nickname === undefined ? {} : { nickname: nickname.trim() }),
    ...(statusText === undefined ? {} : { statusText }),
    ...(bioText === undefined ? {} : { bioText }),
    ...(gender === undefined ? {} : { gender }),
    ...(seeks === undefined ? {} : { seeks }),
    ...(offers === undefined ? {} : { offers }),
    ...(instagramHandle === undefined ? {} : { instagramHandle }),
    ...(completeOnboarding === undefined ? {} : { completeOnboarding }),
  };
}

function parseList(
  body: Record<string, unknown>,
  field: 'seeks' | 'offers',
  isMember: (value: string) => boolean,
): readonly string[] | undefined {
  const raw = body[field];
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) {
    throw validationFailed(`${field} debe tener entre 1 y 3 valores.`);
  }
  const values = raw.map((value) => {
    if (typeof value !== 'string' || !isMember(value)) {
      throw validationFailed(`${field} tiene un valor fuera del catálogo: ${JSON.stringify(value)}.`);
    }
    return value;
  });
  if (new Set(values).size !== values.length) {
    throw validationFailed(`${field} no puede tener valores repetidos.`);
  }
  return values;
}
