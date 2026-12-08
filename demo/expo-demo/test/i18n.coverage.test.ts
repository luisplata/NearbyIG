import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { copy, copyEn, fmt } from '../src/generated/copy';
import { setLocale } from '../src/i18n/locale';
import { settingsCopy } from '../src/i18n/settingsCopy';
import { chatCopy } from '../src/live/chatCopy';
import { liveCopy } from '../src/live/liveCopy';
import { pingsCopy } from '../src/live/pingsCopy';
import { prefsCopy } from '../src/live/prefsCopy';
import { safetyCopy } from '../src/live/safetyCopy';
import { mapCopy } from '../src/map/mapCopy';
import { discoveryCopy } from '../src/screens/discoveryCopy';

/**
 * Cobertura del texto EN (R-4): con `en` no queda copy en español.
 *
 * La denylist NO se escribe a mano: se deriva del propio par ES/EN. Un token es
 * sospechoso cuando aparece en el ES (catálogo + los ocho módulos) y en ninguna
 * cadena EN. Si mañana cambia una traducción, la lista se recalcula sola y no
 * hay que tocar el test.
 *
 * Lo que queda afuera de la denylist son los nombres: la marca, las zonas del
 * fixture, los endónimos del selector y las unidades. Esos se escriben igual en
 * los dos idiomas y no son copy sin traducir.
 *
 * Límite conocido (y aceptado por el design): la resta es de corpus, no por
 * clave. Una cadena ES pegada en la clave de otra no se detecta por token; sí se
 * detecta cuando una clave queda idéntica al ES (segundo bloque) o cuando el
 * pegote introduce una palabra que el EN no usa en ninguna otra parte.
 */

type Pair = { es: Record<string, string>; en: Record<string, string> };

const SOURCES: ReadonlyArray<readonly [string, Pair]> = [
  ['copy', { es: copy, en: copyEn } as unknown as Pair],
  ['liveCopy', liveCopy as unknown as Pair],
  ['safetyCopy', safetyCopy as unknown as Pair],
  ['chatCopy', chatCopy as unknown as Pair],
  ['pingsCopy', pingsCopy as unknown as Pair],
  ['prefsCopy', prefsCopy as unknown as Pair],
  ['mapCopy', mapCopy as unknown as Pair],
  ['discoveryCopy', discoveryCopy as unknown as Pair],
  ['settingsCopy', settingsCopy as unknown as Pair],
];

type Entry = {
  /** `fuente.clave`, para que el fallo diga dónde mirar. */
  id: string;
  source: string;
  key: string;
  es: string;
  en: string | undefined;
};

const ENTRIES: Entry[] = SOURCES.flatMap(([source, pair]) =>
  Object.entries(pair.es).map(([key, es]) => ({
    id: `${source}.${key}`,
    source,
    key,
    es,
    en: pair.en[key],
  })),
);

/** Palabras de al menos 3 letras, sin `{placeholders}`, sin números ni signos. */
const WORD = /[a-z]{3,}/g;

function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function tokens(value: string): Set<string> {
  const bare = fold(value.replace(/\{[^}]*\}/g, ' ')).toLowerCase();
  return new Set(bare.match(WORD) ?? []);
}

function union(entries: readonly Entry[], read: (entry: Entry) => string | undefined): Set<string> {
  const all = new Set<string>();
  for (const entry of entries) {
    const value = read(entry);
    if (value === undefined) continue;
    for (const token of tokens(value)) all.add(token);
  }
  return all;
}

/**
 * Nombres propios, endónimos y unidades: lo único que puede escribir igual en
 * los dos idiomas. Los tokens de la marca salen de sus propias claves; las
 * zonas del fixture, los endónimos del selector y las unidades van literales
 * porque son datos del contrato, no copy traducible.
 */
const NAMES = new Set([
  ...tokens(copy['about.brand']),
  ...tokens(copy['about.club']),
  'nearby', // marca
  'cancun',
  'bogota',
  'colombia', // zonas del fixture
  'espanol',
  'english', // endónimos del selector
  'm',
  'km', // unidades: el piso de 3 letras ya las excluye, quedan por contrato
]);

const ES_TOKENS = union(ENTRIES, (entry) => entry.es);
const EN_TOKENS = union(ENTRIES, (entry) => entry.en);

/** `D = (tokens(ES) \ tokens(EN)) \ NAMES` — el corazón del gate. */
const DENYLIST = new Set([...ES_TOKENS].filter((token) => !EN_TOKENS.has(token) && !NAMES.has(token)));

/** Qué entradas EN usan cada token: distingue etiqueta compartida de copy pegado. */
const EN_OWNERS = new Map<string, Set<string>>();
for (const entry of ENTRIES) {
  if (entry.en === undefined) continue;
  for (const token of tokens(entry.en)) {
    const owners = EN_OWNERS.get(token) ?? new Set<string>();
    owners.add(entry.id);
    EN_OWNERS.set(token, owners);
  }
}

/**
 * Un texto idéntico en los dos idiomas sólo se acepta si es un nombre propio o
 * una etiqueta: un término suelto (`Radar`, `Dataset`, `GPS`) o un texto cuyas
 * palabras ya se usan en el EN de otras claves (`Expo web`). Una frase idéntica
 * es copy sin traducir.
 */
function isInvariant(entry: Entry): boolean {
  const words = tokens(entry.es);
  if (words.size <= 1) return true;
  if ([...words].every((word) => NAMES.has(word))) return true;
  return [...words].every((word) => {
    const owners = EN_OWNERS.get(word);
    if (owners === undefined) return false;
    for (const owner of owners) if (owner !== entry.id) return true;
    return false;
  });
}

const REMOVED_INTENTION = ['da', 'ting'].join('');
const REMOVED_LABEL = ['Ci', 'tas'].join('');
/** Mismo léxico que `scripts/lib/demo-cleanliness.test.mjs`, armado por partes. */
const BANNED = new RegExp(`${REMOVED_INTENTION}|${REMOVED_LABEL}`, 'i');

const UI_ENTRIES = [
  fileURLToPath(new URL('../src/components', import.meta.url)),
  fileURLToPath(new URL('../src/screens', import.meta.url)),
  fileURLToPath(new URL('../src/navigation', import.meta.url)),
  fileURLToPath(new URL('../src/App.tsx', import.meta.url)),
];

/** Un par de copy leído desde la UI: `safetyCopy.es`, `prefsCopy['en']`, etc. */
const DIRECT_PAIR_ACCESS = /\b(?:live|safety|chat|pings|prefs|map|discovery|settings)Copy\s*(?:\.|\[)/;

function walk(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(path, entry.name);
    if (entry.isDirectory()) return walk(absolute);
    // Los propios módulos de copy declaran el par y su `keyof ... .es`.
    if (/Copy\.tsx?$/.test(entry.name)) return [];
    return [absolute];
  });
}

const UI_FILES = UI_ENTRIES.flatMap(walk).filter((file) =>
  ['.ts', '.tsx'].includes(extname(file)),
);

describe('cobertura EN (R-4)', () => {
  it('deriva una denylist no vacía del par ES/EN', () => {
    expect(DENYLIST.size).toBeGreaterThan(0);
    // Anclas: si el EN copiara el ES entero, la lista se vaciaría y el gate no
    // vigilaría nada. Estas dos palabras son ES puro y no aparecen en el EN.
    expect(DENYLIST.has('ubicacion')).toBe(true);
    expect(DENYLIST.has('seguimos')).toBe(true);
  });

  it('ninguna cadena EN contiene un token que sólo existe en ES', () => {
    const offenders: string[] = [];
    for (const entry of ENTRIES) {
      if (entry.en === undefined) continue;
      const hits = [...tokens(entry.en)].filter((token) => DENYLIST.has(token));
      if (hits.length > 0) offenders.push(`${entry.id} [${hits.join(', ')}] → ${entry.en}`);
    }
    expect(offenders).toEqual([]);
  });

  it('cada clave del ES tiene EN y no repite el texto ES', () => {
    const missing: string[] = [];
    const repeated: string[] = [];
    for (const entry of ENTRIES) {
      if (entry.en === undefined) {
        missing.push(entry.id);
        continue;
      }
      if (entry.en === entry.es && !isInvariant(entry)) repeated.push(`${entry.id} → ${entry.es}`);
    }
    expect(missing).toEqual([]);
    expect(repeated).toEqual([]);
  });

  it('las claves del servidor (statusKey / bioKey) resuelven texto EN, no la clave', () => {
    // R-4: lo que llega del backend se pinta por `fmt` con el locale activo.
    setLocale('en');
    for (const key of ['status.p01', 'bio.p01']) {
      const text = fmt(key);
      expect(text, key).not.toBe(key);
      expect(text, key).not.toMatch(/^\[|^status\.|^bio\./);
    }
  });

  it('ninguna cadena EN reusa la intención retirada', () => {
    const offenders: string[] = [];
    for (const entry of ENTRIES) {
      if (entry.en === undefined) continue;
      if (BANNED.test(entry.en)) offenders.push(`${entry.id} → ${entry.en}`);
    }
    expect(offenders).toEqual([]);
    // La raíz prohibida vive en un comentario del design; el estado de pull se
    // dice con "refreshing" en todo el modo live.
    expect(liveCopy.en.pullBusy).toBe('Refreshing…');
  });
});

describe('acceso directo al par de copy (R-4)', () => {
  it('encuentra archivos de UI que auditar', () => {
    expect(UI_FILES.length).toBeGreaterThan(10);
  });

  it('componentes y pantallas no leen los pares: usan text()/fmt()', () => {
    const offenders: string[] = [];
    for (const file of UI_FILES) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, index) => {
        if (!DIRECT_PAIR_ACCESS.test(line)) return;
        const relative = file.slice(file.lastIndexOf('src')).split('\\').join('/');
        offenders.push(`${relative}:${index + 1} → ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
