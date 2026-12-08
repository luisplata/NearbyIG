/**
 * Paridad del catálogo EN contra el ES congelado.
 *
 * `copy.en.json` es un espejo plano de `copy.json` (+ variantes plurales). No
 * entra en `datasetBasis`, así que no mueve el `datasetId` ni el golden. El sync
 * corta con `fatal` si la paridad falla; el test usa la misma función.
 */

const PLURAL_SUFFIXES = ['.one', '.other'];

/**
 * Claves que deben tener variantes plurales en EN. Son las tres que ya usan
 * `{count}` en el catálogo y que consumen `fmtPlural` (a11y.notificationsBadge,
 * discovery.count, notif.unread). Las superficies de los módulos (`liveCopy.profiles`
 * etc.) viven en sus propios pares `{es,en}` y no en este JSON.
 */
const PLURAL_BASES = ['a11y.notificationsBadge', 'discovery.count', 'notif.unread'];

function placeholders(text) {
  return [...String(text).matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',');
}

function isPluralVariant(key, baseKeys) {
  return PLURAL_SUFFIXES.some(
    (suffix) => key.endsWith(suffix) && baseKeys.has(key.slice(0, -suffix.length)),
  );
}

/**
 * Falla si falta una clave, sobra una, cambian los placeholders de una clave o
 * falta una de las 6 variantes plurales. Devuelve el resumen cuando está todo ok.
 */
export function assertCopyEnParity(copy, copyEn) {
  if (copyEn === null || typeof copyEn !== 'object' || Array.isArray(copyEn)) {
    throw new Error('copy.en.json: se esperaba un objeto plano de claves y textos');
  }

  const baseKeys = Object.keys(copy);
  const baseSet = new Set(baseKeys);
  const enKeys = Object.keys(copyEn);
  const problems = [];

  for (const key of baseKeys) {
    if (!Object.hasOwn(copyEn, key)) {
      problems.push(`falta la clave "${key}"`);
      continue;
    }
    const es = placeholders(copy[key]);
    const en = placeholders(copyEn[key]);
    if (es !== en) {
      problems.push(
        `placeholders distintos en "${key}": ES {${es || '—'}} vs EN {${en || '—'}}`,
      );
    }
  }

  for (const key of enKeys) {
    if (baseSet.has(key) || isPluralVariant(key, baseSet)) continue;
    problems.push(`clave extra "${key}"`);
  }

  for (const base of PLURAL_BASES) {
    if (!baseSet.has(base)) continue;
    const expected = placeholders(copy[base]);
    for (const suffix of PLURAL_SUFFIXES) {
      const variant = `${base}${suffix}`;
      if (!Object.hasOwn(copyEn, variant)) {
        problems.push(`falta la variante plural "${variant}"`);
        continue;
      }
      const actual = placeholders(copyEn[variant]);
      if (actual !== expected) {
        problems.push(
          `placeholders distintos en "${variant}": ES {${expected || '—'}} vs EN {${actual || '—'}}`,
        );
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`copy.en.json no respeta la paridad de copy.json:\n- ${problems.join('\n- ')}`);
  }

  return { base: baseKeys.length, total: enKeys.length };
}
