import { useSyncExternalStore } from 'react';

import {
  getLanguageMode,
  getLocale,
  subscribeLocale,
  type LanguageMode,
  type Locale,
} from './locale';

/**
 * Locale activo como hook. Suscribirse en `DemoShell` (raíz de las pantallas)
 * hace que el re-render baje por composición y preserva el estado de cada
 * pantalla: no hay `React.memo` en `src`.
 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}

/** Modo elegido (`auto` | `es` | `en`); lo usa el selector de Ajustes. */
export function useLanguageMode(): LanguageMode {
  return useSyncExternalStore(subscribeLocale, getLanguageMode, getLanguageMode);
}
