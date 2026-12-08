import { afterEach, describe, expect, it, vi } from 'vitest';

import { isNetworkOnline, subscribeVisibility } from '../src/live/connectivity';
import type { LiveSettings } from '../src/live/config';
import { createLiveController, type EventSourceLike } from '../src/live/controller';
import type { DemoSource } from '../src/state/types';

/**
 * **Ciclo de vida con la red caída (D7).**
 *
 * La trampa: `degrade()` hace `logout` y deja `session: null`. Si el latido o el
 * stream cuentan un offline como fallo, veinte segundos sin conexión destruyen
 * una sesión perfectamente viva. Ninguno de estos tests mira "si se ve lindo":
 * miran requests, sesión y logout.
 */

const SETTINGS: LiveSettings = { baseUrl: '/api' };

const SESSION = {
  token: 'tok-1',
  expiresAt: '2026-11-13T12:00:00.000Z',
  regionKey: 'mx',
  profileId: 'mx-p05',
  demoSlot: 5,
  sourceType: 'human',
};

const PROFILE = {
  profileId: 'mx-p01',
  regionKey: 'mx',
  demoSlot: 1,
  sourceType: 'human',
  nickname: 'Vale',
  initials: 'VA',
  intention: 'networking',
  gender: 'female',
  verified: true,
  online: true,
  inUse: false,
  distanceM: 240,
  bearingDeg: 32,
  photoId: 'ph01',
  instagramHandle: 'vale.works',
  statusKey: 'status.p01',
  bioKey: 'bio.p01',
};

type Key = string;

/**
 * Backend mínimo con contador por `METHOD path` y un interruptor de red.
 *
 * `putDown(true)` hace que **todo** falle como `fetch` rechazado por red: es el
 * escenario real de "se fue internet", no un 500. Así cualquier request que se
 * escape de la pausa se nota en el contador y en el fallo.
 */
function makeServer() {
  const counts = new Map<Key, number>();
  let down = false;
  let hold = false;
  /** `PUT /presence` retenidos: se resuelven a mano para simular un request en vuelo. */
  const heldPresence: Array<(error: unknown) => void> = [];
  const bump = (key: Key): void => {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  const fetchImpl = async (url: string, init?: { method?: string }) => {
    const method = init?.method ?? 'GET';
    const key = `${method} ${url.split('?')[0]}`;
    bump(key);
    if (down) {
      throw new TypeError('Failed to fetch');
    }
    if (hold && key === 'PUT /api/presence') {
      return new Promise((_resolve, reject) => {
        heldPresence.push(reject);
      });
    }
    const respond = (status: number, payload: unknown) => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(payload),
    });
    switch (key) {
      case 'POST /api/auth/demo-session':
        return respond(201, SESSION);
      case 'POST /api/auth/stream-ticket':
        return respond(201, { ticket: 'ticket-1' });
      case 'PUT /api/presence':
        return respond(200, {
          profileId: SESSION.profileId,
          regionKey: 'mx',
          zoneKey: 'cdmx',
          online: true,
          fallbackRequired: false,
        });
      case 'GET /api/demo/profiles':
        return respond(200, { profiles: [PROFILE] });
      case 'GET /api/discovery':
        return respond(200, { results: [PROFILE] });
      case 'GET /api/events/poll':
        return respond(200, { events: [], nextCursor: null, hasMore: false });
      case 'GET /api/pings':
        return respond(200, { pings: [] });
      case 'GET /api/matches':
        return respond(200, { matches: [] });
      case 'GET /api/notifications':
        return respond(200, { notifications: [], unreadCount: 0 });
      default:
        return { ok: false, status: 404, text: async () => '{"code":"NOT_FOUND"}' };
    }
  };
  return {
    fetchImpl,
    putDown: (value: boolean): void => {
      down = value;
    },
    holdPresence: (value: boolean): void => {
      hold = value;
    },
    heldPresence: (): number => heldPresence.length,
    /** Los requests retenidos fallan por red, uno por uno. */
    releasePresence: (): void => {
      for (const reject of heldPresence.splice(0)) {
        reject(new TypeError('Failed to fetch'));
      }
    },
    count: (key: Key): number => counts.get(key) ?? 0,
  };
}

type Stub = EventSourceLike & {
  open: () => void;
  fail: () => void;
  closed: boolean;
};

function makeStream() {
  const instances: Stub[] = [];
  const factory = (): EventSourceLike | null => {
    const stub: Stub = {
      closed: false,
      onopen: null,
      onerror: null,
      close: () => {
        stub.closed = true;
      },
      addEventListener: () => undefined,
      open: () => stub.onopen?.(),
      fail: () => stub.onerror?.(),
    };
    instances.push(stub);
    return stub;
  };
  return { factory, instances };
}

/**
 * Timers del controlador.
 *
 * `heartbeatMs` queda en el default de 8 s a propósito: es lo que hace que 24 s
 * offline sean **tres** latidos que no pueden salir. Polling y watchdog se van
 * lejos porque acá el tema es la red, no el transporte.
 */
function makeController(
  server: ReturnType<typeof makeServer>,
  stream: ReturnType<typeof makeStream>,
  onCatalog?: (profiles: unknown, source: DemoSource) => void,
) {
  return createLiveController({
    settings: SETTINGS,
    initialZoneKey: 'cdmx',
    fetchImpl: server.fetchImpl as never,
    createEventSource: stream.factory,
    heartbeatMs: 8_000,
    pollMs: 1_000,
    reseedMs: 600_000,
    pingsMs: 600_000,
    streamStallMs: 600_000,
    watchdogTickMs: 600_000,
    onCatalog: onCatalog as never,
  });
}

/** Deja correr la cadena de promesas del resume: no hay timers en el medio. */
async function flush(): Promise<void> {
  for (let turn = 0; turn < 40; turn += 1) {
    await Promise.resolve();
  }
}

function stubDocument(): { emit: (type: string) => void } {
  const handlers = new Map<string, Set<() => void>>();
  Object.defineProperty(globalThis, 'document', {
    value: {
      visibilityState: 'visible',
      addEventListener(type: string, handler: () => void): void {
        const set = handlers.get(type) ?? new Set<() => void>();
        set.add(handler);
        handlers.set(type, set);
      },
      removeEventListener(type: string, handler: () => void): void {
        handlers.get(type)?.delete(handler);
      },
    },
    configurable: true,
  });
  return {
    emit: (type: string): void => {
      for (const handler of [...(handlers.get(type) ?? [])]) {
        handler();
      }
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as unknown as Record<string, unknown>)['document'];
});

describe('offline del device: la sesión no se destruye (D7)', () => {
  it('24 s sin conexión: 0 PUT, sesión viva, degrade nunca invocado', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const sources: DemoSource[] = [];
    const controller = makeController(server, stream, (_profiles, source) => {
      sources.push(source);
    });

    expect(await controller.start()).toBe(true);
    stream.instances[0].open();
    expect(controller.getState().status).toBe('live');

    const puts = server.count('PUT /api/presence');
    const discoveries = server.count('GET /api/discovery');
    const polls = server.count('GET /api/events/poll');
    // Un `PUT` de arranque: la sesión nació registrada.
    expect(puts).toBe(1);

    // Se va internet *y* la API rechaza por red: cualquier request que se escape
    // de la pausa falla como fallo de red, no como 500.
    server.putDown(true);
    controller.setNetworkOnline(false);

    // El stream se cierra en el acto, sin esperar a que falle.
    expect(stream.instances[0].closed).toBe(true);

    await vi.advanceTimersByTimeAsync(24_000);

    // Tres latidos de 8 s que no se hicieron, ni un discovery, ni un poll.
    expect(server.count('PUT /api/presence')).toBe(puts);
    expect(server.count('GET /api/discovery')).toBe(discoveries);
    expect(server.count('GET /api/events/poll')).toBe(polls);

    const state = controller.getState();
    expect(state.status).toBe('live');
    expect(state.transport).toBe('sse');
    expect(state.session).not.toBeNull();
    expect(state.notice).toBeNull();
    // Lo que hace `degrade()` y acá NO puede pasar: logout y dataset.
    expect(server.count('POST /api/auth/logout')).toBe(0);
    expect(sources).not.toContain('dataset');
    // Y la foto sigue siendo la de la sesión, no la vacía de `degrade`.
    expect(state.discovery).toHaveLength(1);
    expect(state.location).toBe('demo');

    await controller.stop();
  });

  it('el stream y el poll se cierran antes de que el fallo sea contable', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const controller = makeController(server, stream);

    await controller.start();
    stream.instances[0].open();

    server.putDown(true);
    controller.setNetworkOnline(false);

    // El cierre desengancha `onerror` antes de cerrar: un error tardío del
    // transporte viejo no abre polling ni suma un fallo hacia `degrade()`.
    stream.instances[0].fail();

    expect(controller.getState().status).toBe('live');
    expect(controller.getState().transport).toBe('sse');
    expect(controller.getState().notice).toBeNull();

    await vi.advanceTimersByTimeAsync(24_000);
    expect(server.count('GET /api/events/poll')).toBe(0);
    expect(server.count('POST /api/auth/logout')).toBe(0);
    expect(controller.getState().session).not.toBeNull();

    await controller.stop();
  });
  it('un fallo en vuelo durante la pausa no se cuenta: dos no degradan', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const controller = makeController(server, stream);

    await controller.start();
    stream.instances[0].open();

    // Dos latidos en vuelo (el proveedor puede tardar más que el intervalo).
    server.holdPresence(true);
    await vi.advanceTimersByTimeAsync(8_000);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(server.heldPresence()).toBe(2);

    // Se pausa y recién después llegan los dos fallos de red. Sin el guard,
    // `failures` llegaría a 2 y `degrade()` haría logout + `session: null`.
    controller.setNetworkOnline(false);
    server.releasePresence();
    await flush();

    expect(server.count('POST /api/auth/logout')).toBe(0);
    expect(controller.getState().session).not.toBeNull();
    expect(controller.getState().status).toBe('live');
    expect(controller.getState().discovery).toHaveLength(1);

    await controller.stop();
  });
});

describe('volver online: un solo re-PUT (D8)', () => {
  it('re-registra en el acto, una sola vez, y reconecta el transporte', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const controller = makeController(server, stream);

    await controller.start();
    stream.instances[0].open();

    server.putDown(true);
    controller.setNetworkOnline(false);
    await vi.advanceTimersByTimeAsync(24_000);

    server.putDown(false);
    const puts = server.count('PUT /api/presence');
    const discoveries = server.count('GET /api/discovery');
    const tickets = server.count('POST /api/auth/stream-ticket');
    const streams = stream.instances.length;

    controller.setNetworkOnline(true);
    await flush();

    // Un `PUT` inmediato con su `refreshDiscovery`: la TTL de 12 s ya venció.
    expect(server.count('PUT /api/presence')).toBe(puts + 1);
    expect(server.count('GET /api/discovery')).toBe(discoveries + 1);
    // Y el transporte vuelve a existir: sin stream/poll no hay radar.
    expect(server.count('POST /api/auth/stream-ticket')).toBe(tickets + 1);
    expect(stream.instances).toHaveLength(streams + 1);
    expect(stream.instances[streams].closed).toBe(false);

    stream.instances[streams].open();
    expect(controller.getState().status).toBe('live');
    expect(controller.getState().transport).toBe('sse');
    expect(controller.getState().session).not.toBeNull();

    // El latido quedó armado: 24 s después hay tres `PUT` más, no una ráfaga.
    const afterResume = server.count('PUT /api/presence');
    await vi.advanceTimersByTimeAsync(24_000);
    expect(server.count('PUT /api/presence')).toBe(afterResume + 3);

    await controller.stop();
  });

  it('`visibilitychange` a visible re-registra, y la red no lo duplica', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const controller = makeController(server, stream);
    const document = stubDocument();

    await controller.start();
    stream.instances[0].open();

    // Mismo cableado que `LiveProvider`: un handler, el mismo guard.
    const unsubscribe = subscribeVisibility(() => {
      if (!isNetworkOnline()) {
        return;
      }
      void controller.resumePresence();
    });

    // 1) Vuelve la red y, en el mismo gesto, la pestaña pide foco (volver a la
    //    pestaña reconecta la red): una sola escritura de presencia.
    server.putDown(true);
    controller.setNetworkOnline(false);
    await vi.advanceTimersByTimeAsync(24_000);
    server.putDown(false);
    controller.setNetworkOnline(true);
    await flush();
    const afterNetwork = server.count('PUT /api/presence');
    expect(afterNetwork).toBe(2);

    document.emit('visibilitychange');
    await flush();
    expect(server.count('PUT /api/presence')).toBe(afterNetwork);

    // 2) 24 s después la presencia de 12 s venció: la pestaña que vuelve
    //    re-registra en el acto (el latido de 8 s no alcanzó a cubrirlo).
    await vi.advanceTimersByTimeAsync(24_000);
    const beforeFocus = server.count('PUT /api/presence');
    document.emit('visibilitychange');
    await flush();
    expect(server.count('PUT /api/presence')).toBe(beforeFocus + 1);

    unsubscribe();
    await controller.stop();
  });

  it('sin sesión, volver online no escribe nada (el degradado no auto-reconecta)', async () => {
    vi.useFakeTimers();
    const server = makeServer();
    const stream = makeStream();
    const controller = makeController(server, stream);

    // Nunca se abrió sesión: no hay presencia que reanudar.
    controller.setNetworkOnline(false);
    controller.setNetworkOnline(true);
    await flush();

    expect(server.count('PUT /api/presence')).toBe(0);
    expect(controller.getState().session).toBeNull();
  });
});
