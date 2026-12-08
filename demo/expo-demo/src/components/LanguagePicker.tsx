import { StyleSheet, View } from 'react-native';

import { isLanguageSelected, languageOptions } from '../i18n/languageOptions';
import { setLanguageMode } from '../i18n/locale';
import { useLanguageMode, useLocale } from '../i18n/useLocale';
import { space } from '../theme/theme';

import { Chip } from './Chip';

/**
 * Selector de idioma de Ajustes: Automático / Español / English.
 *
 * `setLanguageMode` aplica y notifica en el mismo tick: las pantallas se
 * re-renderizan sin remontarse, así que el estado local de Ajustes (confirmar
 * reset, edición en curso) sobrevive al cambio. "Automático" vuelve a resolver
 * contra el locale del dispositivo.
 *
 * Sólo la opción activa queda `selected`; con `accessibilityRole="radio"` y
 * `accessibilityState.selected` el lector anuncia cuál está elegida.
 */
export function LanguagePicker() {
  const locale = useLocale();
  const mode = useLanguageMode();

  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {languageOptions(locale).map((option) => (
        <Chip
          key={option.mode}
          role="radio"
          label={option.label}
          selected={isLanguageSelected(mode, option.mode)}
          onPress={() => setLanguageMode(option.mode)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[1],
    marginLeft: -2,
  },
});
