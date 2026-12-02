import { OAuth2Client } from 'google-auth-library';
import { AppProblemError } from '../common/problem';

/**
 * Identidad que nos importa del ID token de Google. No guardamos el token: se
 * verifica una vez y se descarta. `sub` es la identidad estable; `email` puede
 * cambiar y no se usa para login.
 */
export interface GoogleIdentity {
  readonly sub: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string;
  readonly picture: string | null;
}

export interface GoogleTokenVerifier {
  verify(idToken: string): Promise<GoogleIdentity>;
}

export const GOOGLE_TOKEN_VERIFIER = Symbol('GOOGLE_TOKEN_VERIFIER');

/**
 * Verificador real: `google-auth-library` valida firma, issuer, audience y
 * expiración. La audience es la allowlist de client IDs (web y Android): el
 * ID token de un cliente desconocido no entra.
 *
 * Sin client IDs configurados el login está apagado y el error es explícito
 * (`501 NOT_IMPLEMENTED`), no un 401 que parezca un token inválido.
 */
export class GoogleIdTokenVerifier implements GoogleTokenVerifier {
  private readonly client = new OAuth2Client();

  constructor(private readonly clientIds: readonly string[]) {}

  async verify(idToken: string): Promise<GoogleIdentity> {
    if (this.clientIds.length === 0) {
      throw new AppProblemError(
        'NOT_IMPLEMENTED',
        'El login con Google no está configurado: falta GOOGLE_CLIENT_IDS.',
      );
    }

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: [...this.clientIds],
      });
      const payload = ticket.getPayload();
      if (payload === undefined || typeof payload.sub !== 'string' || payload.sub === '') {
        throw new AppProblemError(
          'UNAUTHENTICATED',
          'El ID token de Google no trae un `sub` utilizable.',
        );
      }
      return {
        sub: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : '',
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === 'string' ? payload.name : '',
        picture: typeof payload.picture === 'string' ? payload.picture : null,
      };
    } catch (error) {
      if (error instanceof AppProblemError) throw error;
      // Firma, issuer, audience o exp: mismo 401 sin detalle útil para quien
      // intenta adivinar. La causa queda en el log del filtro de problemas.
      throw new AppProblemError('UNAUTHENTICATED', 'El ID token de Google no es válido o venció.', {
        cause: error,
      });
    }
  }
}

/**
 * Verificador de test: mapea un token opaco a una identidad fija. No existe en
 * el grafo de producción; solo lo instancian los tests unitarios.
 */
export class FakeGoogleTokenVerifier implements GoogleTokenVerifier {
  constructor(private readonly identities: ReadonlyMap<string, GoogleIdentity>) {}

  async verify(idToken: string): Promise<GoogleIdentity> {
    const identity = this.identities.get(idToken);
    if (identity === undefined) {
      throw new AppProblemError('UNAUTHENTICATED', 'El ID token de Google no es válido o venció.');
    }
    return identity;
  }
}
