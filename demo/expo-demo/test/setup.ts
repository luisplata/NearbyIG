import { beforeEach } from 'vitest';

import { setLocale } from '../src/i18n/locale';

/**
 * Pin de locale para la suite.
 *
 * El runtime resuelve `auto` sin device a `en` (spec R-1). Los tests de la app
 * están escritos contra el copy ES, así que cada archivo arranca en `es`. Sin
 * este pin, ~46 asserts de textos ES se caen.
 *
 * El set al importar cubre los módulos que resuelven copy al evaluarse (p. ej.
 * `NAV_ITEMS` en `navItems.ts`): `setupFiles` corre antes del archivo de test,
 * pero `beforeEach` todavía no.
 */
setLocale('es');

beforeEach(() => {
  setLocale('es');
});
