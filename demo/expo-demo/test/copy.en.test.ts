import { describe, expect, it } from 'vitest';

import { copy, copyEn, fmt, type CopyKey } from '../src/generated/copy';
import { setLocale } from '../src/i18n/locale';

const PLURAL_VARIANTS = [
  'a11y.notificationsBadge.one',
  'a11y.notificationsBadge.other',
  'discovery.count.one',
  'discovery.count.other',
  'notif.unread.one',
  'notif.unread.other',
] as const;

function placeholders(text: string): string {
  return [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',');
}

const enTable = copyEn as Record<string, string>;

describe('catálogo EN (R-3 / R-4)', () => {
  it('cubre todas las claves de CopyKey con placeholders idénticos', () => {
    for (const key of Object.keys(copy) as CopyKey[]) {
      expect(Object.hasOwn(copyEn, key), key).toBe(true);
      expect(placeholders(enTable[key]), key).toBe(placeholders(copy[key]));
    }
  });

  it('no agrega claves fuera del catálogo salvo las variantes plurales', () => {
    const base = new Set(Object.keys(copy));
    for (const key of Object.keys(enTable)) {
      const allowed = base.has(key) || (PLURAL_VARIANTS as readonly string[]).includes(key);
      expect(allowed, key).toBe(true);
    }
  });

  it('las 6 variantes plurales existen y conservan sus placeholders', () => {
    const owners: Record<string, string> = {
      'a11y.notificationsBadge.one': 'a11y.notificationsBadge',
      'a11y.notificationsBadge.other': 'a11y.notificationsBadge',
      'discovery.count.one': 'discovery.count',
      'discovery.count.other': 'discovery.count',
      'notif.unread.one': 'notif.unread',
      'notif.unread.other': 'notif.unread',
    };
    for (const variant of PLURAL_VARIANTS) {
      expect(Object.hasOwn(enTable, variant), variant).toBe(true);
      expect(placeholders(enTable[variant]), variant).toBe(
        placeholders(copy[owners[variant] as CopyKey]),
      );
    }
  });

  it('con en ningún fmt(k) cae al fallback [k]', () => {
    setLocale('en');
    for (const key of Object.keys(copy) as CopyKey[]) {
      const out = fmt(key);
      expect(out, key).not.toBe(`[${key}]`);
      expect(out, key).not.toMatch(/^\[[a-z]+\.[a-z0-9.]+\]$/);
    }
  });

  it('las claves visibles de UI quedan traducidas', () => {
    setLocale('en');
    expect(fmt('about.title')).toBe('About');
    expect(fmt('settings.title')).toBe('Settings');
    expect(fmt('privacy.title')).toBe('Privacy');
    expect(fmt('discovery.title')).toBe('Near you');
    expect(fmt('settings.reset')).toBe('Restart demo');
  });
});
