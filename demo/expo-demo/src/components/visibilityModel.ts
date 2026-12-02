import type { CopyKey } from '../generated/copy';
import type { DemoState } from '../state/types';

export type GhostSwitchModel = {
  /** `true` = el perfil se ve en descubrimiento. Es lo que muestra el switch. */
  visible: boolean;
  disabled: boolean;
  labelKey: CopyKey;
  stateKey: CopyKey;
};

/**
 * Modelo de presentación del switch de visibilidad del header.
 *
 * **El reducer no cambia.** `ghost` sigue significando "pausa" para los guards
 * del ping y el server; lo que se invierte es sólo la lectura: un switch
 * encendido tiene que significar "visible", que es lo que espera cualquiera.
 * Antes el control mostraba `ghost` crudo y por eso "encendido" quería decir
 * "oculto": la doble negación que confundía al usuario.
 */
export function ghostSwitch(state: Pick<DemoState, 'ghost' | 'overlay'>): GhostSwitchModel {
  return {
    visible: !state.ghost,
    disabled: state.overlay === 'profile' || state.overlay === 'chat',
    labelKey: 'settings.visibility',
    stateKey: state.ghost ? 'settings.hidden' : 'settings.visible',
  };
}
