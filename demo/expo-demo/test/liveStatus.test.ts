import { describe, expect, it } from 'vitest';

import { liveCopy } from '../src/live/liveCopy';
import { emptyLiveState, type LiveState } from '../src/live/types';
import {
  liveLocationText,
  liveNoticeText,
  liveStatusText,
  liveSessionText,
  liveTransportText,
  resolveNotice,
  showOnline,
  zoneCauseText,
} from '../src/live/status';

/**
 * La barra ya no es un switch: el estado cuenta qué está pasando y el dataset del
 * build no se ofrece como modo. Estos textos son la mitad visible de esa
 * decisión, así que se testean como funciones puras.
 */
const state = (patch: Partial<LiveState>): LiveState => ({ ...emptyLiveState(), ...patch });

describe('estado de la barra', () => {
  it('sin sesión el estado es el dataset local, no un modo "mock"', () => {
    expect(liveStatusText('dataset', emptyLiveState())).toBe('dataset local');
    expect(liveCopy.es).not.toHaveProperty('mock');
    expect(liveCopy.es).not.toHaveProperty('live');
  });

  it('conectando gana sobre el origen: el usuario ve que algo está pasando', () => {
    expect(liveStatusText('dataset', state({ status: 'connecting' }))).toBe('conectando…');
  });

  it('una sesión viva y una degradada a polling se distinguen', () => {
    expect(liveStatusText('live', state({ status: 'live', transport: 'sse' }))).toBe('en vivo');
    expect(liveStatusText('live', state({ status: 'polling', transport: 'polling' }))).toBe(
      'en vivo por polling',
    );
  });

  it('si la API falló se dice sin conexión, aunque el catálogo sea el del build', () => {
    const offline = state({ status: 'offline', notice: 'unreachable' });
    expect(liveStatusText('dataset', offline)).toBe('sin conexión');
    expect(liveNoticeText(offline.notice)).toContain('dataset local');
  });

  it('el aviso no habla de "mock": el piso es el dataset del build', () => {
    for (const notice of ['unreachable', 'session-lost'] as const) {
      expect(liveNoticeText(notice) ?? '').not.toMatch(/mock/i);
    }
    expect(liveNoticeText('unconfigured')).toContain('EXPO_PUBLIC_API_URL');
  });

  it('sin zona elegida el estado lo dice: no hay sesión que fingir', () => {
    expect(liveStatusText('dataset', state({ status: 'needs-zone' }))).toBe('elegí una zona demo');
  });

  it('la ubicación se cuenta con la zona: "zona demo (Cancún)" no es "zona demo"', () => {
    expect(liveLocationText(emptyLiveState())).toBeNull();
    expect(liveLocationText(state({ location: 'gps', zoneKey: 'bogota' }))).toBe('GPS');
    expect(liveLocationText(state({ location: 'demo', zoneKey: 'cdmx' }))).toBe('zona demo (Cancún)');
    expect(liveLocationText(state({ location: 'demo', zoneKey: 'bogota' }))).toBe(
      'zona demo (Bogotá)',
    );
  });

  it('cada causa del sheet tiene su texto, y ninguna dice "zona demo" a secas', () => {
    const causes = [
      'initial',
      'denied',
      'timeout',
      'unavailable',
      'unsupported',
      'insecure',
      'outside-zone',
    ] as const;
    expect(new Set(causes.map((cause) => zoneCauseText(cause))).size).toBe(causes.length);
    expect(zoneCauseText('denied')).toMatch(/bloqueada/i);
    expect(zoneCauseText('insecure')).toMatch(/HTTPS/i);
    expect(zoneCauseText('outside-zone')).toMatch(/fuera de México y Colombia/i);
  });

  it('el gate no promete "no disponible en tu zona" y conserva causeOutside para el sheet demo', () => {
    expect(liveCopy.es).not.toHaveProperty('locationOutside');
    expect(liveCopy.en).not.toHaveProperty('locationOutside');
    for (const locale of ['es', 'en'] as const) {
      for (const value of Object.values(liveCopy[locale])) {
        expect(value, `${locale}: ${value}`).not.toMatch(
          /no está disponible en tu zona|not available in your area/i,
        );
      }
    }
    // El sheet demo (`ZoneSheet`) sigue usando `causeOutside` vía `status.ts`.
    expect(liveCopy.es.causeOutside).toBeTruthy();
    expect(liveCopy.en.causeOutside).toBeTruthy();
    expect(zoneCauseText('outside-zone')).toBe('Tu ubicación está fuera de México y Colombia.');
  });

  it('la línea de sesión y el transporte sólo existen con sesión', () => {
    expect(liveSessionText(emptyLiveState())).toBeNull();
    expect(liveTransportText(emptyLiveState())).toBeNull();
    const live = state({
      transport: 'sse',
      session: {
        token: 'tok',
        expiresAt: '2026-11-13T12:00:00.000Z',
        regionKey: 'mx',
        profileId: 'mx-p05',
        demoSlot: 5,
        sourceType: 'human',
      },
    });
    expect(liveTransportText(live)).toBe('stream');
    expect(liveSessionText(live)).toContain('región mx');
    expect(liveSessionText(live)).toContain('slot 5');
  });
});

/**
 * Conectividad honesta: "sin conexión" es del device, `unreachable` es del
 * server. La precedencia es literal (no un ranking) porque cada aviso pide una
 * acción distinta.
 */
describe('aviso efectivo (offline del device)', () => {
  it('sin aviso previo, sin conexión gana', () => {
    expect(resolveNotice(null, true)).toBe('no-network');
    expect(resolveNotice(null, false)).toBeNull();
  });

  it('sesión perdida sobrevive a la reconexión: gana siempre', () => {
    expect(resolveNotice('session-lost', true)).toBe('session-lost');
    expect(resolveNotice('session-lost', false)).toBe('session-lost');
  });

  it('offline tapa los avisos del server, que dependen de la red', () => {
    expect(resolveNotice('unreachable', true)).toBe('no-network');
    expect(resolveNotice('degraded', true)).toBe('no-network');
  });

  it('con red arriba, API caída sigue siendo `unreachable`, nunca `no-network`', () => {
    expect(resolveNotice('unreachable', false)).toBe('unreachable');
    expect(resolveNotice('degraded', false)).toBe('degraded');
  });

  it('`unconfigured` y `outside-zone` no son problemas de red y no compiten', () => {
    expect(resolveNotice('unconfigured', true)).toBe('unconfigured');
    expect(resolveNotice('outside-zone', true)).toBe('outside-zone');
  });

  it('el copy del aviso dice "sin conexión" y nunca "sin red"', () => {
    expect(liveNoticeText('no-network')).toContain('Sin conexión');
    expect(liveNoticeText('no-network') ?? '').not.toMatch(/sin red/i);
  });
});

describe('showOnline: presencia viva', () => {
  it('sólo con catálogo live, sesión viva y device online', () => {
    expect(showOnline('live', state({ status: 'live' }), false)).toBe(true);
    expect(showOnline('live', state({ status: 'polling' }), false)).toBe(true);
  });

  it('sin conexión, fuera de live o sin sesión abierta es false', () => {
    expect(showOnline('live', state({ status: 'live' }), true)).toBe(false);
    expect(showOnline('dataset', state({ status: 'live' }), false)).toBe(false);
    expect(showOnline('live', state({ status: 'connecting' }), false)).toBe(false);
    expect(showOnline('live', state({ status: 'idle' }), false)).toBe(false);
    expect(showOnline('live', state({ status: 'offline' }), false)).toBe(false);
  });
});

describe('barra sin conexión', () => {
  it('sin red el estado dice "sin conexión" aunque la sesión siga viva', () => {
    expect(liveStatusText('live', state({ status: 'live' }), true)).toBe('sin conexión');
    expect(liveStatusText('dataset', emptyLiveState(), true)).toBe('sin conexión');
  });

  it('con red el estado sigue contando lo que pasa', () => {
    expect(liveStatusText('live', state({ status: 'live' }), false)).toBe('en vivo');
    expect(liveStatusText('dataset', emptyLiveState(), false)).toBe('dataset local');
  });
});
