import type { DemoSource } from '../state/types';

import { liveText, type LiveCopyKey } from './liveCopy';
import type { LiveNotice, LiveState, ZonePromptCause } from './types';

/**
 * Textos derivados del estado live. Puro y testeado: el componente sólo pinta.
 * Un aviso no compite con el estado: convive, porque el estado dice lo que sigue
 * andando y el aviso dice qué se rompió.
 */

export function liveNoticeText(notice: LiveNotice | null): string | null {
  switch (notice) {
    case null:
      return null;
    case 'unconfigured':
      return liveText('notConfiguredHint');
    case 'unreachable':
      return liveText('noticeUnreachable');
    case 'session-lost':
      return liveText('noticeSessionLost');
    case 'degraded':
      return liveText('noticeDegraded');
    case 'no-network':
      return liveText('noticeNoNetwork');
    case 'outside-zone':
      return liveText('geolocationOutside');
  }
}

/**
 * Aviso efectivo cuando el device está sin conexión.
 *
 * Precedencia literal, no una tabla de rangos: `session-lost` gana porque obliga
 * a re-autenticar y sobrevive a la reconexión; `no-network` es la causa raíz que
 * el usuario arregla en el device; `unreachable` y `degraded` son del server y
 * quedan tapados mientras no haya red. `unconfigured` y `outside-zone` no
 * compiten: sin API no hay request, y fuera de zona el problema es ubicación.
 */
export function resolveNotice(notice: LiveNotice | null, offline: boolean): LiveNotice | null {
  if (notice === 'session-lost') {
    return 'session-lost';
  }
  if (offline && (notice === null || notice === 'unreachable' || notice === 'degraded')) {
    return 'no-network';
  }
  return notice;
}

/**
 * ¿Se puede afirmar presencia viva? Sólo con catálogo del backend, sesión viva
 * (stream o polling) y device online. Fuera de live el dataset son flags
 * congelados: pintar el punto verde ahí mentiría sobre quién está conectado.
 */
export function showOnline(source: DemoSource, live: LiveState, offline: boolean): boolean {
  if (source !== 'live' || offline) {
    return false;
  }
  return live.status === 'live' || live.status === 'polling';
}

/** Nombre corto de la zona demo (`CDMX`, `Bogotá`); la clave cruda si es nueva. */
export function zoneNameText(zoneKey: string | null): string | null {
  if (zoneKey === null) {
    return null;
  }
  if (zoneKey === 'cdmx') {
    return liveText('zoneCdmxShort');
  }
  if (zoneKey === 'bogota') {
    return liveText('zoneBogotaShort');
  }
  return zoneKey;
}

/**
 * Motivo del sheet de zona, uno por causa. El encabezado (`zoneLead`) ya dice
 * "no pudimos usar tu ubicación"; esto agrega **por qué**, que es lo que permite
 * destrabarlo. `initial` no es una falla: es la primera visita.
 */
export function zoneCauseText(cause: ZonePromptCause): string {
  const key: LiveCopyKey =
    cause === 'initial'
      ? 'zoneLeadInitial'
      : cause === 'denied'
        ? 'causeDenied'
        : cause === 'unavailable'
          ? 'causeUnavailable'
          : cause === 'timeout'
            ? 'causeTimeout'
            : cause === 'unsupported'
              ? 'causeUnsupported'
              : cause === 'insecure'
                ? 'causeInsecure'
                : 'causeOutside';
  return liveText(key);
}

/**
 * Línea de estado de la barra: siempre una, nunca vacía.
 *
 * El estado manda sobre el origen: "conectando…" mientras se abre la sesión y
 * "sin conexión" si se cayó, sin importar que el catálogo todavía sea el del
 * build. "elegí una zona demo" es el estado propio de `needs-zone`: sin zona no
 * hay región con la que abrir sesión, y la barra no puede fingir que hay una.
 *
 * Sin conexión del device (`offline`) gana sobre todo lo demás: mientras no haya
 * red, "conectando…", "en vivo" o "elegí una zona" prometen algo que no puede
 * pasar. Es el mismo texto que usa la sesión caída porque la causa visible para
 * el usuario es la misma.
 */
export function liveStatusText(source: DemoSource, live: LiveState, offline = false): string {
  if (offline) {
    return liveText('statusOffline');
  }
  if (live.status === 'needs-zone') {
    return liveText('statusNeedsZone');
  }
  if (live.status === 'connecting') {
    return liveText('statusConnecting');
  }
  if (live.status === 'offline') {
    return liveText('statusOffline');
  }
  if (source !== 'live') {
    return liveText('statusDataset');
  }
  switch (live.status) {
    case 'live':
      return liveText('statusLive');
    case 'polling':
      return liveText('statusPolling');
    case 'idle':
      return liveText('statusDataset');
  }
}

/** `región mx · mx-p05 · slot 5`, o `null` sin sesión. */
export function liveSessionText(live: LiveState): string | null {
  const session = live.session;
  if (session === null) {
    return null;
  }
  return liveText('sessionLine', {
    region: session.regionKey,
    profileId: session.profileId,
    slot:
      session.demoSlot === null
        ? liveText('guest')
        : liveText('slot', { slot: String(session.demoSlot) }),
  });
}

/** `stream` / `polling` / `null` cuando todavía no hay transporte. */
export function liveTransportText(live: LiveState): string | null {
  if (live.transport === 'sse') {
    return liveText('transportSse');
  }
  if (live.transport === 'polling') {
    return liveText('transportPolling');
  }
  return null;
}

/**
 * De dónde salen las distancias: `GPS` o `zona demo (CDMX)`. La zona va en el
 * texto a propósito: con dos regiones en el catálogo, "zona demo" sola no dice
 * si el radar habla de México o de Colombia.
 */
export function liveLocationText(live: LiveState): string | null {
  if (live.location === 'gps') {
    return liveText('gps');
  }
  if (live.location === 'demo') {
    const zone = zoneNameText(live.zoneKey);
    return zone === null ? liveText('demoZone') : liveText('demoZoneIn', { zone });
  }
  return null;
}

export function liveCountText(count: number): string {
  return liveText.plural('profiles', count);
}
