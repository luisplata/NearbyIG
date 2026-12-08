import { describe, expect, it } from 'vitest';

import { discoveryCopy } from '../src/screens/discoveryCopy';

describe('copy del vacío de descubrimiento', () => {
  it('la densidad ya no promete dos personas conectadas', () => {
    for (const locale of ['es', 'en'] as const) {
      const value = discoveryCopy[locale].emptyDensity;
      expect(value, locale).not.toMatch(/dos personas|two people/i);
      expect(value, locale).toMatch(locale === 'es' ? /radio/i : /radius/i);
    }
  });

  it('el vacío offline habla de conexión, nunca de "sin red"', () => {
    expect(discoveryCopy.es.emptyOffline).toMatch(/sin conexión/i);
    expect(discoveryCopy.es.emptyOffline).not.toMatch(/sin red/i);
    expect(discoveryCopy.en.emptyOffline).toMatch(/no connection/i);
  });

  it('la actividad típica se rotula como referencia, no como presencia', () => {
    expect(discoveryCopy.es.typicalTitle).toMatch(/típica/i);
    expect(discoveryCopy.en.typicalTitle).toMatch(/typical/i);
    for (const locale of ['es', 'en'] as const) {
      expect(discoveryCopy[locale].typicalNote).toMatch(
        locale === 'es' ? /referencia/i : /reference/i,
      );
    }
  });
});
