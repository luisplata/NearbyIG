import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { focusRing } from '../theme/focusRing';
import { useFocusVisible } from '../theme/useFocusVisible';
import { colors, fontFamily, fontSize, space } from '../theme/theme';

import { Icon } from './Icon';

/**
 * Switch de visibilidad del header.
 *
 * **Verde = visible, rojo = oculto.** El estado del reducer sigue siendo
 * `ghost` (pausa), pero el control no lo muestra crudo: encendido significa lo
 * que el usuario espera, "me ven". El color va acompañado de texto y de un
 * ícono, así que la información no depende sólo del color (daltonismo) ni de un
 * ojito que se lee al revés.
 *
 * 44 px de alto para el target, rol `switch` y `aria-checked` = visible.
 */
export function VisibilitySwitch({
  visible,
  disabled,
  onToggle,
}: {
  visible: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const focus = useFocusVisible();
  const tone = visible ? colors.online : colors.danger;
  const label = fmt(visible ? 'settings.visible' : 'settings.hidden');

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={fmt('settings.visibility')}
      accessibilityValue={{ text: label }}
      accessibilityState={{ checked: visible, disabled }}
      aria-checked={visible}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onToggle}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      onPointerDown={focus.onPointerDown}
      style={({ pressed }) => [
        styles.button,
        focusRing(focus.focused && !disabled),
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <View style={[styles.track, { backgroundColor: tone }]}>
        <View
          style={[
            styles.thumb,
            { marginLeft: visible ? 20 : 0 },
          ]}
        >
          <Icon name={visible ? 'check' : 'close'} size={12} color={tone} />
        </View>
      </View>
      <Text numberOfLines={1} style={[styles.label, { color: tone }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space[1],
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pressed: {
    backgroundColor: colors.surfaceAlt,
  },
  disabled: {
    opacity: 0.5,
  },
  track: {
    width: 44,
    height: 24,
    borderRadius: 12,
    padding: 3,
    justifyContent: 'center',
  },
  thumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[0],
  },
});
