/**
 * Store de conectividad del device.
 *
 * **Por qué un módulo y no `LiveState.offline`.** El controlador live es puro y
 * sin DOM: meterle listeners de `window` obligaría a inyectar eventos en cada
 * test del controlador. Este singleton es el único lector de la red, y el
 * provider lo espeja al controlador en un solo efecto.
 *
 * **Web manda `navigator.onLine`; nativo no lo tiene.** En el navegador el
 * valor y los eventos `online`/`offline` son la verdad. En nativo (RN) no hay
 * `navigator.onLine` ni `visibilitychange`: el único probe real es el latido, y
 * `reportNetworkResult()` deja que un request fallido marque la pista. Sin
 * dependencias nuevas (nada de NetInfo/expo-network): el diseño lo prohíbe.
 *
 * Sin DOM no explota: los `subscribe*` son no-op y todo cae al último snapshot.
 */

/** Suscriptor sin argumento: el snapshot se lee con `isNetworkOnline()`. */
type Listener = () => void;

/**
 * Superficie mínima de `window`/`document` que usamos. Estructural a propósito:
 * el archivo compila igual para web y para nativo, donde esos tipos pueden no
 * existir en el `lib` del proyecto.
 */
type EventTargetLike = {
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
};

/** Valor forzado por un test (`setNetworkOnline`); `null` = manda el runtime. */
let forcedOnline: boolean | null = null;

/** Último valor conocido cuando el runtime no expone `navigator.onLine`. */
let lastKnownOnline = true;

const networkListeners = new Set<Listener>();
const visibilityListeners = new Set<Listener>();

let networkTarget: EventTargetLike | null = null;
let visibilityTarget: EventTargetLike | null = null;

function globalObject(): Record<string, unknown> {
  return globalThis as unknown as Record<string, unknown>;
}

function eventTarget(name: 'window' | 'document'): EventTargetLike | null {
  const candidate = globalObject()[name] as Partial<EventTargetLike> | undefined;
  if (candidate === undefined || candidate === null) {
    return null;
  }
  if (typeof candidate.addEventListener !== 'function') {
    return null;
  }
  if (typeof candidate.removeEventListener !== 'function') {
    return null;
  }
  return candidate as EventTargetLike;
}

/**
 * `navigator.onLine` si el runtime lo expone como booleano (web). En nativo y en
 * Node el global `navigator` existe pero sin `onLine`, así que `null` = "no hay
 * fuente": el store cae al último snapshot.
 */
function navigatorOnline(): boolean | null {
  const nav = globalObject()['navigator'] as { onLine?: unknown } | undefined;
  if (nav === undefined || nav === null) {
    return null;
  }
  return typeof nav.onLine === 'boolean' ? nav.onLine : null;
}

function notifyNetwork(): void {
  for (const listener of [...networkListeners]) {
    listener();
  }
}

function notifyVisibility(): void {
  for (const listener of [...visibilityListeners]) {
    listener();
  }
}

const handleOffline = (): void => {
  lastKnownOnline = false;
  notifyNetwork();
};

const handleOnline = (): void => {
  lastKnownOnline = true;
  notifyNetwork();
};

const handleVisibilityChange = (): void => {
  notifyVisibility();
};

function bindNetwork(): void {
  if (networkTarget !== null) {
    return;
  }
  const target = eventTarget('window');
  if (target === null) {
    return;
  }
  target.addEventListener('offline', handleOffline);
  target.addEventListener('online', handleOnline);
  networkTarget = target;
}

function unbindNetwork(): void {
  if (networkTarget === null) {
    return;
  }
  networkTarget.removeEventListener('offline', handleOffline);
  networkTarget.removeEventListener('online', handleOnline);
  networkTarget = null;
}

function bindVisibility(): void {
  if (visibilityTarget !== null) {
    return;
  }
  const target = eventTarget('document');
  if (target === null) {
    return;
  }
  target.addEventListener('visibilitychange', handleVisibilityChange);
  visibilityTarget = target;
}

function unbindVisibility(): void {
  if (visibilityTarget === null) {
    return;
  }
  visibilityTarget.removeEventListener('visibilitychange', handleVisibilityChange);
  visibilityTarget = null;
}

/**
 * Snapshot de la red: `true` = online.
 *
 * El valor forzado (tests) gana; después manda `navigator.onLine` —leyéndolo en
 * cada llamada, no una vez al importar, porque el navegador lo actualiza antes
 * de disparar el evento—; sin fuente, el último snapshot (default online).
 */
export function isNetworkOnline(): boolean {
  if (forcedOnline !== null) {
    return forcedOnline;
  }
  const navigatorValue = navigatorOnline();
  if (navigatorValue !== null) {
    lastKnownOnline = navigatorValue;
    return navigatorValue;
  }
  return lastKnownOnline;
}

/**
 * Se suscribe a los cambios de red (firma 1:1 con `useSyncExternalStore`). El
 * binding de `window` se abre con el primer suscriptor y se cierra con el último.
 */
export function subscribeNetwork(callback: () => void): () => void {
  networkListeners.add(callback);
  bindNetwork();
  return () => {
    networkListeners.delete(callback);
    if (networkListeners.size === 0) {
      unbindNetwork();
    }
  };
}

/**
 * Se suscribe a `visibilitychange` (volver a primer plano). Sin `document`
 * (nativo, Node) es un no-op que devuelve un unsubscribe válido.
 */
export function subscribeVisibility(callback: () => void): () => void {
  visibilityListeners.add(callback);
  bindVisibility();
  return () => {
    visibilityListeners.delete(callback);
    if (visibilityListeners.size === 0) {
      unbindVisibility();
    }
  };
}

/**
 * Fuerza el estado de red. Es la puerta de los tests: idempotente y sin tocar
 * los bindings. En producción nadie lo llama — la red la dicen los eventos.
 */
export function setNetworkOnline(online: boolean): void {
  if (forcedOnline === online) {
    return;
  }
  forcedOnline = online;
  lastKnownOnline = online;
  notifyNetwork();
}

/**
 * Pista de resultado de red (nativo): un request que falló por red es la única
 * señal disponible. En web es no-op: `navigator.onLine` manda y un 5xx con red
 * arriba **no** es "sin conexión" (es `unreachable`).
 */
export function reportNetworkResult(online: boolean): void {
  if (forcedOnline !== null) {
    return;
  }
  if (navigatorOnline() !== null) {
    return;
  }
  if (lastKnownOnline === online) {
    return;
  }
  lastKnownOnline = online;
  notifyNetwork();
}

/** Limpia forzado, snapshot, listeners y bindings DOM. `beforeEach` de la suite. */
export function resetConnectivityForTests(): void {
  forcedOnline = null;
  lastKnownOnline = true;
  networkListeners.clear();
  visibilityListeners.clear();
  unbindNetwork();
  unbindVisibility();
}
