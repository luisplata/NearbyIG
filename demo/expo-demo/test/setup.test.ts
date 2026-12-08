import { describe, expect, it } from 'vitest';

import { getLocale } from '../src/i18n/locale';

/**
 * Guard del pin de locale: si `vitest.config.mts` pierde `setupFiles`, este
 * test se pone rojo porque el runtime resuelve `auto` sin device a `en`.
 */
describe('pin de locale de la suite', () => {
  it('arranca en es', () => {
    expect(getLocale()).toBe('es');
  });
});
