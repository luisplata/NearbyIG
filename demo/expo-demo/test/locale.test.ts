import { describe, expect, it, vi } from 'vitest';

import { fmtPlural } from '../src/generated/copy';
import { defineCopy, copyText, interpolate } from '../src/i18n/copy';
import {
  getLanguageMode,
  getLocale,
  normalizeLocale,
  resolveLocale,
  setLanguageMode,
  setLocale,
  subscribeLocale,
} from '../src/i18n/locale';

describe('normalización de locale (R-1)', () => {
  it.each([
    ['es-MX', 'es'],
    ['ES', 'es'],
    ['es-AR', 'es'],
    ['en-US', 'en'],
    ['EN-us', 'en'],
    ['pt-BR', 'en'],
    ['', 'en'],
    [null, 'en'],
    [undefined, 'en'],
  ] as const)('%s ⇒ %s', (raw, expected) => {
    expect(normalizeLocale(raw)).toBe(expected);
  });
});

describe('resolución y precedencia (R-1)', () => {
  it('la elección explícita gana sobre el device', () => {
    expect(resolveLocale('es', ['en-US'])).toBe('es');
    expect(resolveLocale('en', ['es-MX'])).toBe('en');
  });

  it('auto toma el primer locale del dispositivo', () => {
    expect(resolveLocale('auto', ['es-MX', 'en-US'])).toBe('es');
    expect(resolveLocale('auto', ['pt-BR', 'es-AR'])).toBe('en');
  });

  it('auto sin device cae en en', () => {
    expect(resolveLocale('auto', [])).toBe('en');
  });

  it('setLanguageMode aplica el locale del device en auto', () => {
    setLanguageMode('auto');
    // En `environment: 'node'` no hay módulo nativo; como mucho `navigator`.
    expect(['es', 'en']).toContain(getLocale());
    expect(getLanguageMode()).toBe('auto');
  });
});

describe('estado del módulo y suscripción', () => {
  it('setLocale cambia el locale activo y notifica una vez', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    setLocale('es');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('setLanguageMode persiste el modo elegido', () => {
    setLanguageMode('en');
    expect(getLanguageMode()).toBe('en');
    setLanguageMode('auto');
    expect(getLanguageMode()).toBe('auto');
  });
});

describe('interpolación y fallback de clave (R-3)', () => {
  it('interpola parámetros repetidos', () => {
    expect(interpolate('{name} y {name}', { name: 'Ana' })).toBe('Ana y Ana');
  });

  it('un parámetro faltante deja {name}', () => {
    expect(interpolate('{a}', {})).toBe('{a}');
    expect(interpolate('Hola {name}', {})).toBe('Hola {name}');
  });

  it('una clave inexistente devuelve [key]', () => {
    expect(fmtPlural('no.existe', 1)).toBe('[no.existe]');
  });
});

describe('fmt y fmtPlural por locale', () => {
  it('en usa el catálogo EN y es el ES', () => {
    setLocale('en');
    expect(fmtPlural('a11y.notificationsBadge', 1, { count: 1 })).toBe(
      '1 unread notification',
    );
    setLocale('es');
    expect(fmtPlural('a11y.notificationsBadge', 1, { count: 1 })).toBe(
      '1 notificaciones sin leer',
    );
  });

  it('fmtPlural elige .one para 1 y .other para el resto', () => {
    setLocale('en');
    expect(fmtPlural('discovery.count', 1, { radius: '5 km' })).toBe('1 person in 5 km');
    expect(fmtPlural('discovery.count', 6, { radius: '5 km' })).toBe('6 people in 5 km');
  });
});

describe('defineCopy / copyText', () => {
  const pair = defineCopy({
    es: { hello: 'Hola {name}', bad: 'Hay {count} personas' },
    en: {
      hello: 'Hello {name}',
      bad: '{count} people',
      'bad.one': '{count} person',
      'bad.other': '{count} people',
    },
  });

  it('el text() resuelve por locale y cae al ES sin traducción', () => {
    const text = copyText(pair);
    setLocale('en');
    expect(text('hello', { name: 'Ana' })).toBe('Hello Ana');
    setLocale('es');
    expect(text('hello', { name: 'Ana' })).toBe('Hola Ana');
  });

  it('plural usa .one/.other en EN y el base en ES', () => {
    const text = copyText(pair);
    setLocale('en');
    expect(text.plural('bad', 1)).toBe('1 person');
    expect(text.plural('bad', 3)).toBe('3 people');
    setLocale('es');
    expect(text.plural('bad', 3)).toBe('Hay 3 personas');
  });

  it('una clave inexistente devuelve [key]', () => {
    const text = copyText(pair);
    expect(text('nope' as 'hello')).toBe('[nope]');
  });
});
