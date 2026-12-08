/**
 * Distancia según el contrato: `< 1000` → `"N m"`; si no → `"X,Y km"` o
 * `"X.Y km"` según el locale activo, con una decimal.
 *
 * Sin `Intl`: el formato no puede depender del locale del navegador ni del
 * device. El separador decimal lo decide `getLocale()` (`es` → coma, `en` →
 * punto); los metros no cambian entre idiomas. `formatRadius` delega acá.
 */
import { getLocale, type Locale } from '../i18n/locale';

export function formatDistance(distanceM: number, locale: Locale = getLocale()): string {
  if (distanceM < 1000) {
    return `${distanceM} m`;
  }
  const tenths = Math.round((distanceM * 10) / 1000);
  const whole = Math.floor(tenths / 10);
  const decimal = tenths % 10;
  const separator = locale === 'en' ? '.' : ',';
  return `${whole}${separator}${decimal} km`;
}

/** Formato de un radio del contrato (mismos valores que `formatDistance`). */
export function formatRadius(radiusM: number, locale: Locale = getLocale()): string {
  return formatDistance(radiusM, locale);
}
