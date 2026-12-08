/**
 * Modelo puro del selector de idioma.
 *
 * Separado del componente para poder testear el mapeo modo → etiqueta →
 * selección sin renderer (el entorno de Vitest es `node`, sin React Native).
 * Las etiquetas salen del par ES/EN de `settingsCopy`, no de `getLocale()`: el
 * test pasa el locale por parámetro.
 */
import type { LanguageMode, Locale } from './locale';
import { settingsCopy } from './settingsCopy';

export type LanguageOption = {
  mode: LanguageMode;
  label: string;
};

/** Opciones del selector en el orden que se muestran: Automático, ES, EN. */
export function languageOptions(locale: Locale): readonly LanguageOption[] {
  const pair = settingsCopy[locale];
  return [
    { mode: 'auto', label: pair.languageAuto },
    { mode: 'es', label: pair.languageEs },
    { mode: 'en', label: pair.languageEn },
  ];
}

/** Sólo una opción está seleccionada: la que coincide con el modo activo. */
export function isLanguageSelected(current: LanguageMode, option: LanguageMode): boolean {
  return current === option;
}
