import { describe, expect, it } from 'vitest';

import { isLanguageSelected, languageOptions } from '../src/i18n/languageOptions';

describe('selector de idioma (R-6)', () => {
  it('ofrece Automático, Español y English en ese orden', () => {
    expect(languageOptions('es').map((option) => option.mode)).toEqual(['auto', 'es', 'en']);
  });

  it('traduce sólo Automático; los endónimos no cambian', () => {
    const es = languageOptions('es');
    const en = languageOptions('en');
    expect(es.map((option) => option.label)).toEqual(['Automático', 'Español', 'English']);
    expect(en.map((option) => option.label)).toEqual(['Automatic', 'Español', 'English']);
  });

  it('marca exactamente la opción activa', () => {
    for (const mode of ['auto', 'es', 'en'] as const) {
      const selected = languageOptions('es').filter((option) =>
        isLanguageSelected(mode, option.mode),
      );
      expect(selected).toHaveLength(1);
      expect(selected[0]?.mode).toBe(mode);
    }
  });
});
