import type { ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { focusRing } from '../theme/focusRing';
import { useFocusVisible } from '../theme/useFocusVisible';

/**
 * Fila/contendor presionable con foco visible y etiqueta semántica. Es la base
 * de tarjetas, filas de ajustes y botones de icono.
 *
 * El foco es el anillo compartido de `focusRing`: antes era un `borderWidth: 2`
 * que agrandaba la tarjeta y dibujaba un rectángulo sobre el `borderRadius`.
 */
export function PressableRow({
  accessibilityLabel,
  onPress,
  style,
  children,
  accessibilityState,
}: {
  accessibilityLabel: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  accessibilityState?: { selected?: boolean; disabled?: boolean };
}) {
  const focus = useFocusVisible();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      onPress={onPress}
      onFocus={focus.onFocus}
      onBlur={focus.onBlur}
      onPointerDown={focus.onPointerDown}
      style={({ pressed }) => [style, focusRing(focus.focused), pressed && pressedStyle]}
    >
      {children}
    </Pressable>
  );
}

const pressedStyle = { opacity: 0.86 } as const;
