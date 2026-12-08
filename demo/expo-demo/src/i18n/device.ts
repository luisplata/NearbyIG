/**
 * Locales del dispositivo.
 *
 * Orden: `expo-localization` (nativo) → `navigator.languages` (web) → `[]`.
 * Todo va dentro de `try/catch` y la dependencia se pide con `require` en el
 * cuerpo de la función: en el entorno de tests (`node`, sin `navigator`) el
 * módulo nativo no existe y no puede romper el import ni el arranque.
 */

type LocaleInfo = {
  languageTag?: string | null;
  languageCode?: string | null;
};

type ExpoLocalization = {
  getLocales?: () => readonly LocaleInfo[];
};

type NavigatorLike = {
  languages?: readonly string[];
  language?: string;
};

function readExpoLocales(): readonly string[] {
  try {
    // `typeof` sobre un binding inexistente es seguro (no lanza).
    if (typeof require !== 'function') return [];
    const module = require('expo-localization') as ExpoLocalization;
    const locales = module.getLocales?.() ?? [];
    return locales
      .map((entry) => entry.languageTag ?? entry.languageCode ?? '')
      .filter((tag) => typeof tag === 'string' && tag !== '');
  } catch {
    return [];
  }
}

function readNavigatorLanguages(): readonly string[] {
  try {
    const nav = (globalThis as { navigator?: NavigatorLike }).navigator;
    if (nav === undefined) return [];
    if (Array.isArray(nav.languages) && nav.languages.length > 0) return nav.languages;
    if (typeof nav.language === 'string' && nav.language !== '') return [nav.language];
    return [];
  } catch {
    return [];
  }
}

export function getDeviceLocales(): readonly string[] {
  const fromExpo = readExpoLocales();
  if (fromExpo.length > 0) return fromExpo;
  return readNavigatorLanguages();
}
