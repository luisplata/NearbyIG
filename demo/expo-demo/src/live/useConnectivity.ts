import { useSyncExternalStore } from 'react';

import { isNetworkOnline, subscribeNetwork } from './connectivity';

/**
 * Conectividad del device como hook: `true` = online.
 *
 * `useSyncExternalStore` en vez de un `useState` + effect: el store ya tiene el
 * snapshot y los listeners, así que el hook no duplica estado ni puede quedar
 * desincronizado cuando dos componentes escuchan a la vez.
 */
export function useConnectivity(): boolean {
  return useSyncExternalStore(subscribeNetwork, isNetworkOnline, isNetworkOnline);
}
