import { describe, expect, it } from 'vitest';

import { resolveNotice, showOnline } from '../src/live/status';
import { emptyLiveState, type LiveState, type LiveStatus } from '../src/live/types';
import { discoveryLayout, showsTypicalActivity } from '../src/screens/discoveryBody';
import { discoveryText } from '../src/screens/discoveryCopy';
import { activityZoneFor } from '../src/screens/typicalActivity';

/**
 * **Integración de los tres vacíos, sin renderer.**
 *
 * El proyecto no monta componentes en tests, así que lo que aquí se integra son
 * las piezas puras que la pantalla cablea: el aviso (`resolveNotice`), la
 * honestidad de "en línea" (`showOnline`), la variante del vacío
 * (`discoveryLayout`) y el bloque de actividad (`showsTypicalActivity`).
 *
 * Lo que se cuida es la promesa al usuario con 0 perfiles: **offline no se
 * disfraza de densidad ausente, y los filtros no se disfrazan de falta de red**.
 */

function liveAt(status: LiveStatus, presenceZoneKey: string | null = 'cdmx'): LiveState {
  const transport = status === 'live' ? 'sse' : status === 'polling' ? 'polling' : 'none';
  return { ...emptyLiveState(), status, transport, presenceZoneKey };
}

/** Una foto completa de lo que se pinta con 0 perfiles. */
function zeroProfiles(options: {
  offline: boolean;
  filtered?: boolean;
  status?: LiveStatus;
  presenceZoneKey?: string | null;
}) {
  const live = liveAt(options.status ?? 'live', options.presenceZoneKey);
  const filtered = options.filtered ?? false;
  const layout = discoveryLayout('list', 0, filtered, options.offline);
  return {
    showOnline: showOnline('live', live, options.offline),
    notice: resolveNotice(null, options.offline),
    layout,
    activity:
      showsTypicalActivity(layout) && activityZoneFor(live.presenceZoneKey) !== null,
  };
}

describe('offline con 0 perfiles', () => {
  it('ni presencia viva, ni densidad: vacío offline con actividad típica', () => {
    expect(zeroProfiles({ offline: true })).toEqual({
      showOnline: false,
      notice: 'no-network',
      layout: 'emptyOffline',
      activity: true,
    });
  });

  it('con filtros activos sigue siendo offline, no un vacío de filtros', () => {
    // La causa es la red: ofrecer "limpiar filtros" no arreglaría nada.
    expect(zeroProfiles({ offline: true, filtered: true })).toEqual({
      showOnline: false,
      notice: 'no-network',
      layout: 'emptyOffline',
      activity: true,
    });
  });

  it('el texto habla de conexión, no de densidad', () => {
    expect(discoveryText('emptyOffline')).toMatch(/sin conexión/i);
    expect(discoveryText('emptyOffline')).not.toMatch(/sin red/i);
  });

  it('el radar nunca se tapa, ni offline ni con actividad de más', () => {
    const live = liveAt('live');
    expect(showOnline('live', live, true)).toBe(false);
    expect(resolveNotice(null, true)).toBe('no-network');
    // El radar sin puntos sigue siendo radar: no hay cartel ni actividad.
    expect(discoveryLayout('radar', 0, false, true)).toBe('radarMap');
    expect(showsTypicalActivity('radarMap')).toBe(false);
  });

  it('una sesión caída sigue ganándole al offline', () => {
    // `session-lost` obliga a re-autenticar: no lo tapa la causa raíz.
    expect(resolveNotice('session-lost', true)).toBe('session-lost');
  });
});

describe('con red y 0 perfiles', () => {
  it('sin filtros: densidad real, presencia viva y actividad típica', () => {
    expect(zeroProfiles({ offline: false })).toEqual({
      showOnline: true,
      notice: null,
      layout: 'emptyDensity',
      activity: true,
    });
  });

  it('con filtros: vacío de filtros, sin actividad que distraiga del CTA', () => {
    expect(zeroProfiles({ offline: false, filtered: true })).toEqual({
      showOnline: true,
      notice: null,
      layout: 'emptyList',
      activity: false,
    });
  });

  it('sin zona de presencia (null o desconocida) no hay actividad en ningún vacío', () => {
    for (const offline of [true, false]) {
      expect(zeroProfiles({ offline, presenceZoneKey: null }).activity, `null/${offline}`).toBe(
        false,
      );
      expect(
        zeroProfiles({ offline, presenceZoneKey: 'cancun' }).activity,
        `cancun/${offline}`,
      ).toBe(false);
    }
    // La zona real sí habilita el bloque, y el layout/rádares no cambian.
    expect(zeroProfiles({ offline: false, presenceZoneKey: 'bogota' }).activity).toBe(true);
    expect(zeroProfiles({ offline: false, presenceZoneKey: null }).layout).toBe('emptyDensity');
    expect(zeroProfiles({ offline: true, presenceZoneKey: null }).layout).toBe('emptyOffline');
    expect(discoveryLayout('radar', 0, false, true)).toBe('radarMap');
    expect(showsTypicalActivity('radarMap')).toBe(false);
  });

  it('la densidad no promete gente que la demo no puede mostrar', () => {
    expect(discoveryText('emptyDensity')).not.toMatch(/dos personas/i);
  });

  it('volver online invierte el aviso sin tocar la sesión', () => {
    expect(resolveNotice(null, false)).toBeNull();
    expect(resolveNotice('unreachable', false)).toBe('unreachable');
    // Y `unreachable` (API caída con red) nunca se confunde con `no-network`.
    expect(resolveNotice('unreachable', true)).toBe('no-network');
  });
});

describe('dataset intacto fuera de live', () => {
  it('sin source live no se afirma presencia aunque el status diga live', () => {
    expect(showOnline('dataset', liveAt('live'), false)).toBe(false);
    expect(showOnline('dataset', liveAt('idle'), false)).toBe(false);
  });

  it('con perfiles visibles no hay vacío: la lista se pinta igual offline', () => {
    expect(discoveryLayout('list', 2, false, true)).toBe('list');
    expect(discoveryLayout('list', 2, true, true)).toBe('list');
    expect(showsTypicalActivity('list')).toBe(false);
  });

  it('el estado "conectando" no afirma presencia viva', () => {
    expect(showOnline('live', liveAt('connecting'), false)).toBe(false);
    expect(showOnline('live', liveAt('polling'), false)).toBe(true);
  });
});
