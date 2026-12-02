import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { colors, fontSize, space } from '../theme/theme';

import { Icon } from './Icon';

/**
 * Banner persistente de visibilidad (F-8).
 *
 * Sólo se monta cuando el perfil está **oculto**: el estado visible no necesita
 * un cartel que ocupe pantalla. El copy entra por prop porque el modo live
 * necesita decir otra cosa (el server te tiene invisible, pero vos seguís
 * viendo) y el catálogo congelado no se reescribe para eso.
 */
export function GhostBanner({ onDisable, message }: { onDisable: () => void; message?: string }) {
  const text = message ?? fmt('settings.ghostOn');
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Icon name="close" size={16} color={colors.danger} />
      <Text numberOfLines={2} style={styles.text}>
        {text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={fmt('settings.showAgain')}
        onPress={onDisable}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}
      >
        <Text style={styles.actionLabel}>{fmt('settings.showAgain')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space[2],
    paddingVertical: 6,
    backgroundColor: colors.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: colors.danger,
  },
  text: {
    flex: 1,
    fontSize: fontSize[0],
    color: colors.text,
  },
  action: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space[1],
  },
  pressed: {
    opacity: 0.7,
  },
  actionLabel: {
    fontSize: fontSize[1],
    color: colors.accent,
  },
});
