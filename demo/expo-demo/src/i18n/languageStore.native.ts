import * as SecureStore from 'expo-secure-store';

import type { LanguageMode } from './locale';

/**
 * Preferencia de idioma — versión nativa.
 *
 * Mismo contrato que `languageStore.ts` (web), con `expo-secure-store` en vez
 * de `localStorage` porque `window.localStorage` no existe en el runtime de
 * Android. Sigue el patrón de `live/sessionStore.native.ts`: memoria primero,
 * escritura en segundo plano y ninguna promesa rechazada hacia el provider.
 */
const KEY = 'nearbyig.language';
let memory: LanguageMode | null = null;

export function isLanguageMode(value: unknown): value is LanguageMode {
  return value === 'auto' || value === 'es' || value === 'en';
}

export async function loadLanguage(): Promise<LanguageMode | null> {
  if (memory !== null) return memory;
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (isLanguageMode(raw)) {
      memory = raw;
      return raw;
    }
    if (raw !== null) {
      void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
    }
    return null;
  } catch {
    return memory;
  }
}

export async function saveLanguage(mode: LanguageMode): Promise<void> {
  memory = mode;
  try {
    await SecureStore.setItemAsync(KEY, mode);
  } catch {
    // Sólo memoria: la elección se pierde al cerrar, pero la app funciona.
  }
}
