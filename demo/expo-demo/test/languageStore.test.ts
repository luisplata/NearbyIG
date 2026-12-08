import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
  };
}

describe('languageStore web (R-2)', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['es', 'en', 'auto'] as const)('guarda y lee %s en nearbyig.language', async (mode) => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    const { loadLanguage, saveLanguage } = await import('../src/i18n/languageStore');

    await saveLanguage(mode);
    expect(await loadLanguage()).toBe(mode);
    expect(storage.setItem).toHaveBeenLastCalledWith('nearbyig.language', mode);
  });

  it('un valor corrupto devuelve null y se descarta', async () => {
    const storage = fakeStorage({ 'nearbyig.language': 'klingon' });
    vi.stubGlobal('localStorage', storage);
    const { loadLanguage } = await import('../src/i18n/languageStore');

    expect(await loadLanguage()).toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith('nearbyig.language');
  });

  it('un storage que lanza no rompe el arranque', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('boom');
      },
      setItem: () => {
        throw new Error('boom');
      },
      removeItem: () => undefined,
    });
    const { loadLanguage, saveLanguage } = await import('../src/i18n/languageStore');

    await expect(loadLanguage()).resolves.toBeNull();
    await expect(saveLanguage('en')).resolves.toBeUndefined();
  });

  it('sin localStorage usa la copia en memoria', async () => {
    vi.stubGlobal('localStorage', undefined);
    const { loadLanguage, saveLanguage } = await import('../src/i18n/languageStore');

    expect(await loadLanguage()).toBeNull();
    await saveLanguage('en');
    expect(await loadLanguage()).toBe('en');
  });
});
