/**
 * Copy de preferencias y del perfil propio.
 *
 * Mismo motivo que `liveCopy` / `mapCopy` / `pingsCopy`: el catálogo compartido
 * alimenta el `datasetId` del artefacto congelado. La restauración de
 * preferencias es de la app Expo, no del artefacto mock.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const prefsCopy = defineCopy({
  es: {
    reset: 'Restablecer preferencias',
    resetHint:
      'Vuelve radio y filtros a los valores de fábrica. No cambia tu zona ni tu sesión.',

    soundsLabel: 'Sonidos',
    soundsHint:
      'Un tono corto para ping, match y mensaje. Se activan con el primer toque en la pantalla.',
    soundsBlocked: 'Tocá la pantalla para activar los sonidos.',

    selfLive: 'perfil de la sesión',
    selfFallback: 'Perfil del dataset: la API todavía no devolvió tu perfil de la sesión.',
    selfGuest: 'Sesión de invitado: no hay perfil propio en el catálogo.',
  },
  en: {
    reset: 'Reset preferences',
    resetHint:
      'Restores radius and filters to factory values. It does not change your zone or session.',

    soundsLabel: 'Sounds',
    soundsHint:
      'A short tone for ping, match and message. They turn on with the first tap on the screen.',
    soundsBlocked: 'Tap the screen to turn on sounds.',

    selfLive: 'session profile',
    selfFallback: 'Dataset profile: the API has not returned your session profile yet.',
    selfGuest: 'Guest session: there is no profile of your own in the catalog.',
  },
});

export type PrefsCopyKey = keyof typeof prefsCopy.es;

/** Texto de preferencias: locale activo → ES → `[key]`. */
export const prefsText = copyText(prefsCopy);
