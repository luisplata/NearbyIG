/**
 * Locale activo de la demo.
 *
 * El idioma vive en una variable de módulo y no en un contexto de React: hay
 * código que pinta texto y no es React (`live/status.ts`, `navigation`,
 * controladores y tests). `fmt()` y los `text()` de cada módulo leen
 * `getLocale()` en cada llamada, así el cambio se ve sin remontar nada.
 *
 * `setLanguageMode` aplica, persiste y notifica en el mismo tick. El provider
 * (`I18nProvider`) hidrata la preferencia guardada antes del primer render.
 */
import { getDeviceLocales } from './device';
import { saveLanguage } from './languageStore';

export type Locale = 'es' | 'en';
export type LanguageMode = 'auto' | Locale;

type Listener = () => void;

let currentLocale: Locale = 'en';
let currentMode: LanguageMode = 'auto';
const listeners = new Set<Listener>();

/**
 * Normaliza un tag del sistema (`es-MX`, `EN-us`, `pt-BR`) al locale soportado.
 * Cualquier valor vacío, desconocido o indefinido cae en `en` (R-1).
 */
export function normalizeLocale(raw: string | null | undefined): Locale {
  const value = (raw ?? '').trim().toLowerCase();
  if (value.startsWith('es')) return 'es';
  if (value.startsWith('en')) return 'en';
  return 'en';
}

/**
 * Precedencia: elección explícita > primer locale del dispositivo > `en`.
 * `auto` sin device detectable (tests, SSR) resuelve a `en`: el pin de `es` de
 * la suite lo pone el setup de tests, no el runtime.
 */
export function resolveLocale(mode: LanguageMode, device: readonly string[]): Locale {
  if (mode === 'es' || mode === 'en') return mode;
  const candidate = device.find((tag) => typeof tag === 'string' && tag.trim() !== '');
  return candidate === undefined ? 'en' : normalizeLocale(candidate);
}

export function getLocale(): Locale {
  return currentLocale;
}

export function getLanguageMode(): LanguageMode {
  return currentMode;
}

/**
 * Aplica un modo y avisa a los suscriptores. No persiste: lo usan la
 * hidratación (que no debe reescribir la preferencia si el storage demoró) y
 * `setLanguageMode`. Expone el locale resultante para quien lo necesite.
 */
export function applyLanguageMode(
  mode: LanguageMode,
  device: readonly string[] = getDeviceLocales(),
): Locale {
  currentMode = mode;
  currentLocale = resolveLocale(mode, device);
  for (const listener of listeners) listener();
  return currentLocale;
}

/** Elección del usuario: aplica, persiste (fire-and-forget) y notifica. */
export function setLanguageMode(mode: LanguageMode): void {
  applyLanguageMode(mode);
  void saveLanguage(mode);
}

/** Atajo de `setLanguageMode` para un locale ya resuelto. */
export function setLocale(locale: Locale): void {
  setLanguageMode(locale);
}

export function subscribeLocale(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
