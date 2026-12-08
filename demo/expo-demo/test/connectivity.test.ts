import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  isNetworkOnline,
  reportNetworkResult,
  resetConnectivityForTests,
  setNetworkOnline,
  subscribeNetwork,
  subscribeVisibility,
} from '../src/live/connectivity';

/**
 * El store de red es un singleton de módulo: cada test lo deja como lo encontró.
 * `navigator` en Node 22 existe pero **sin** `onLine`, que es exactamente el
 * caso nativo (RN): el guard `typeof onLine === 'boolean'` tiene que caer al
 * snapshot y no a `undefined`.
 */
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

type Handler = () => void;

function fakeTarget() {
  const handlers = new Map<string, Set<Handler>>();
  return {
    target: {
      addEventListener(type: string, handler: Handler): void {
        const set = handlers.get(type) ?? new Set<Handler>();
        set.add(handler);
        handlers.set(type, set);
      },
      removeEventListener(type: string, handler: Handler): void {
        handlers.get(type)?.delete(handler);
      },
    },
    emit(type: string): void {
      for (const handler of [...(handlers.get(type) ?? [])]) {
        handler();
      }
    },
    count(type: string): number {
      return handlers.get(type)?.size ?? 0;
    },
  };
}

function stubNavigator(onLine?: boolean): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: onLine === undefined ? {} : { onLine },
    configurable: true,
  });
}

function stubWindow(): ReturnType<typeof fakeTarget> {
  const fake = fakeTarget();
  Object.defineProperty(globalThis, 'window', {
    value: fake.target,
    configurable: true,
  });
  return fake;
}

function stubDocument(): ReturnType<typeof fakeTarget> {
  const fake = fakeTarget();
  Object.defineProperty(globalThis, 'document', {
    value: fake.target,
    configurable: true,
  });
  return fake;
}

afterEach(() => {
  if (originalNavigator === undefined) {
    delete (globalThis as unknown as Record<string, unknown>)['navigator'];
  } else {
    Object.defineProperty(globalThis, 'navigator', originalNavigator);
  }
  delete (globalThis as unknown as Record<string, unknown>)['window'];
  delete (globalThis as unknown as Record<string, unknown>)['document'];
});

describe('conectividad: sin fuente de runtime (nativo/Node)', () => {
  it('arranca online y acepta la pista del latido', () => {
    expect(isNetworkOnline()).toBe(true);
    const listener = vi.fn();
    subscribeNetwork(listener);
    reportNetworkResult(false);
    expect(isNetworkOnline()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('la pista es idempotente: repetir el mismo resultado no notifica', () => {
    const listener = vi.fn();
    subscribeNetwork(listener);
    reportNetworkResult(false);
    reportNetworkResult(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('el unsubscribe corta la notificación', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeNetwork(listener);
    unsubscribe();
    reportNetworkResult(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('conectividad: web con navigator.onLine', () => {
  it('lee el valor del navegador y lo sigue en cada llamada', () => {
    stubNavigator(true);
    expect(isNetworkOnline()).toBe(true);
    stubNavigator(false);
    expect(isNetworkOnline()).toBe(false);
  });

  it('online/offline de window notifican a los suscriptores', () => {
    stubNavigator(true);
    const window = stubWindow();
    const listener = vi.fn();
    subscribeNetwork(listener);

    stubNavigator(false);
    window.emit('offline');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(isNetworkOnline()).toBe(false);

    stubNavigator(true);
    window.emit('online');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(isNetworkOnline()).toBe(true);
  });

  it('el binding de window se abre con el primer suscriptor y se cierra con el último', () => {
    stubNavigator(true);
    const window = stubWindow();
    const first = subscribeNetwork(() => {});
    expect(window.count('online')).toBe(1);
    expect(window.count('offline')).toBe(1);
    const second = subscribeNetwork(() => {});
    expect(window.count('online')).toBe(1);
    second();
    expect(window.count('online')).toBe(1);
    first();
    expect(window.count('online')).toBe(0);
    expect(window.count('offline')).toBe(0);
  });

  it('`reportNetworkResult` es no-op en web: un 5xx con red no es "sin conexión"', () => {
    stubNavigator(true);
    const listener = vi.fn();
    subscribeNetwork(listener);
    reportNetworkResult(false);
    expect(isNetworkOnline()).toBe(true);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('conectividad: estado forzado y reset', () => {
  it('setNetworkOnline fuerza aunque el navegador diga otra cosa', () => {
    stubNavigator(true);
    const listener = vi.fn();
    subscribeNetwork(listener);
    setNetworkOnline(false);
    expect(isNetworkOnline()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    setNetworkOnline(false);
    expect(listener).toHaveBeenCalledTimes(1);
    setNetworkOnline(true);
    expect(isNetworkOnline()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('resetConnectivityForTests vuelve a online, limpia forzado y listeners', () => {
    setNetworkOnline(false);
    const listener = vi.fn();
    subscribeNetwork(listener);
    resetConnectivityForTests();
    expect(isNetworkOnline()).toBe(true);
    reportNetworkResult(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('conectividad: visibilidad', () => {
  it('visibilitychange sólo avisa a los suscriptores de visibilidad', () => {
    const document = stubDocument();
    const onNetwork = vi.fn();
    const onVisibility = vi.fn();
    subscribeNetwork(onNetwork);
    subscribeVisibility(onVisibility);
    document.emit('visibilitychange');
    expect(onVisibility).toHaveBeenCalledTimes(1);
    expect(onNetwork).not.toHaveBeenCalled();
  });

  it('sin document (nativo) el subscribe es un no-op con unsubscribe válido', () => {
    const onVisibility = vi.fn();
    const unsubscribe = subscribeVisibility(onVisibility);
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
    expect(onVisibility).not.toHaveBeenCalled();
  });
});
