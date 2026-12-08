/**
 * Preferencia de idioma — versión web.
 *
 * `nearbyig.language` es una clave propia (no vive dentro de `preferences`):
 * resetear la demo no cambia el idioma. Un fallo de storage nunca rompe el
 * arranque: se cae a la copia en memoria y el provider decide con el device.
 */
import type { LanguageMode } from './locale';

const KEY = 'nearbyig.language';
let memory: LanguageMode | null = null;

export function isLanguageMode(value: unknown): value is LanguageMode {
  return value === 'auto' || value === 'es' || value === 'en';
}

export async function loadLanguage(): Promise<LanguageMode | null> {
  if (memory !== null) return memory;
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (storage === undefined) return null;
    const raw = storage.getItem(KEY);
    if (isLanguageMode(raw)) {
      memory = raw;
      return raw;
    }
    if (raw !== null) {
      // Valor corrupto: se descarta para no volver a leerlo.
      storage.removeItem(KEY);
    }
    return null;
  } catch {
    return memory;
  }
}

export async function saveLanguage(mode: LanguageMode): Promise<void> {
  memory = mode;
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (storage === undefined) return;
    storage.setItem(KEY, mode);
  } catch {
    // Sólo memoria: la elección se pierde al recargar, pero la app funciona.
  }
}
