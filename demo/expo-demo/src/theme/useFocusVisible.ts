import { useRef, useState } from 'react';

/**
 * Foco visible **sólo con teclado**, como `:focus-visible` en CSS.
 *
 * En React Native Web, un click enfoca el `Pressable` igual que Tab. El anillo
 * de foco compartido se dibuja con `box-shadow`, así que sin esta distinción
 * aparecía al tocar con el mouse: el "borde amarillo" que no se quiere ver al
 * hacer click. El hook marca el pointerdown y apaga el anillo en ese caso; Tab
 * sigue mostrándolo.
 */
export function useFocusVisible() {
  const [focused, setFocused] = useState(false);
  const pointer = useRef(false);

  return {
    focused,
    onFocus: (): void => {
      if (!pointer.current) setFocused(true);
    },
    onBlur: (): void => {
      pointer.current = false;
      setFocused(false);
    },
    onPointerDown: (): void => {
      pointer.current = true;
      setFocused(false);
    },
  };
}
