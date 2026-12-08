/**
 * Copy del selector de idioma.
 *
 * Vive con el código y no en `demo/shared/copy.json` por la misma razón que el
 * resto de los módulos: el catálogo compartido fija el `datasetId` del artefacto
 * publicado. El selector es de la app Expo.
 *
 * **Los endónimos no se traducen.** "Español" y "English" se escriben igual en
 * los dos idiomas: quien busca su idioma lo reconoce por su nombre nativo, no
 * por el exónimo del idioma activo. Sólo el título, la ayuda y "Automático"
 * cambian con el locale.
 */
import { copyText, defineCopy } from './copy';

export const settingsCopy = defineCopy({
  es: {
    languageTitle: 'Idioma',
    languageHint: 'Automático usa el idioma del dispositivo. Podés cambiarlo cuando quieras.',
    languageAuto: 'Automático',
    languageEs: 'Español',
    languageEn: 'English',
  },
  en: {
    languageTitle: 'Language',
    languageHint: 'Automatic follows your device language. You can change it any time.',
    languageAuto: 'Automatic',
    languageEs: 'Español',
    languageEn: 'English',
  },
});

export type SettingsCopyKey = keyof typeof settingsCopy.es;

/** Texto del selector: locale activo → ES → `[key]`. */
export const settingsText = copyText(settingsCopy);
