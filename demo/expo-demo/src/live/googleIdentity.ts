/**
 * Único lugar donde vive la URL del script de Google Identity Services. La UI no
 * reparte URLs absolutas: el test de privacidad exige que sólo los módulos de
 * configuración (mapa, API) las contengan.
 */
export const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';

/** `EXPO_PUBLIC_*` se inlinea al compilar: acceso estático, sin destructuring. */
export function googleClientId(): string {
  return process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? '';
}
