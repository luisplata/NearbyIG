import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { getDeviceLocales } from './device';
import { applyLanguageMode } from './locale';
import { loadLanguage } from './languageStore';
import { useLocale } from './useLocale';

/**
 * Hidratación del idioma antes del primer render.
 *
 * Orden: device (síncrono) → preferencia guardada con timeout de 150 ms →
 * `stored ?? 'auto'` → aplicar → `ready`. Storage colgado o que lanza no frena
 * el arranque: gana el device. La app no pinta hasta `ready`, así no hay
 * parpadeo ES→EN.
 *
 * `document.documentElement.lang` se sincroniza acá (sólo web); el HTML
 * exportado sigue saliendo con `es` porque no corre JS.
 */
const STORAGE_TIMEOUT_MS = 150;

const I18nReadyContext = createContext(false);

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const locale = useLocale();

  useEffect(() => {
    let cancelled = false;
    // El device se lee una vez, antes de esperar el storage: si el timeout
    // vence, la decisión ya tiene el locale del teléfono en la mano.
    const device = getDeviceLocales();
    void withTimeout(loadLanguage(), STORAGE_TIMEOUT_MS).then((stored) => {
      if (cancelled) return;
      applyLanguageMode(stored ?? 'auto', device);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = locale;
  }, [ready, locale]);

  return <I18nReadyContext.Provider value={ready}>{children}</I18nReadyContext.Provider>;
}

/** `true` recién cuando el storage (o su timeout) ya resolvió el idioma. */
export function useI18nReady(): boolean {
  return useContext(I18nReadyContext);
}
