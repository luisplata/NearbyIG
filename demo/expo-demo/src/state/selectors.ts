import { fixtures } from '../generated/fixtures';

import type { AvatarRenderState, DemoState, UiProfile } from './types';

/**
 * Perfil por `id`, o `null` si no existe en el catálogo activo.
 *
 * El segundo parámetro es el dataset (`state.catalog`): el build lo deja por
 * defecto y el modo live pasa el catálogo del backend. Sin default, cada
 * llamada de una pantalla tendría que conocer el origen.
 */
export function profileById(
  id: string | null,
  catalog: readonly UiProfile[] = fixtures.profiles,
): UiProfile | null {
  if (id === null) {
    return null;
  }
  return catalog.find((profile) => profile.id === id) ?? null;
}

/** Opciones del filtrado. `ignoreOnline` para cuando no hay presencia viva. */
export type VisibleProfileOptions = {
  /**
   * Ignora `filters.onlineOnly`. Fuera de live o sin conexión el flag `online`
   * del dataset está congelado: no puede decidir quién está conectado ahora.
   * No se toca la elección del usuario (el reducer no se muta); sólo se omite
   * al calcular la foto.
   */
  ignoreOnline?: boolean;
};

/**
 * Perfiles visibles: sin bloqueados, dentro del radio, con los filtros activos
 * y ordenados por distancia ascendente (empatan por `id`). El catálogo live ya
 * viene sin población sintética: acá no hay nada que recortar por origen.
 */
export function visibleProfiles(
  state: DemoState,
  options: VisibleProfileOptions = {},
): UiProfile[] {
  const ignoreOnline = options.ignoreOnline === true;
  // Sin filtro explícito de intención se muestran los 10 perfiles del dataset
  // (CONTRACT.md §9, punto 2). La intención propia actúa como filtro por defecto
  // sólo cuando el usuario la elige (SET_SELF_INTENTION).
  const intentions = state.filters.intentions;
  const gender = state.filters.gender;
  const result: UiProfile[] = [];
  for (const profile of state.catalog) {
    if (state.blocked.includes(profile.id)) {
      continue;
    }
    if (profile.distanceM > state.filters.radiusM) {
      continue;
    }
    if (intentions !== null && !intentions.includes(profile.intention)) {
      continue;
    }
    if (gender !== null && profile.gender !== gender) {
      continue;
    }
    if (state.filters.verifiedOnly && !profile.verified) {
      continue;
    }
    if (!ignoreOnline && state.filters.onlineOnly && !profile.online) {
      continue;
    }
    result.push(profile);
  }
  result.sort((a, b) => {
    const byDistance = a.distanceM - b.distanceM;
    return byDistance !== 0 ? byDistance : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return result;
}

/** Notificaciones sin leer (badge). */
export function unreadCount(state: DemoState): number {
  return state.notifications.filter((notification) => !notification.read).length;
}

/**
 * Badge de pings de la barra inferior.
 *
 * En modo live el número es la bandeja real (pendientes que todavía esperan
 * respuesta) **más los mensajes sin leer** de los matches: el chat vive dentro de
 * Pings, así que un mensaje nuevo tiene que mover el mismo tab o el usuario no
 * se entera de que hay algo para leer. En dataset es el guion del mock.
 * Mezclarlos contaría dos veces el mismo ping cuando la sesión live arranca con
 * el catálogo del build.
 */
export function pingsBadgeCount(
  state: DemoState,
  livePending: number,
  liveUnreadMessages: number = 0,
): number {
  if (state.source !== 'live') {
    return state.incomingPings.length;
  }
  return livePending + Math.max(0, liveUnreadMessages);
}

/**
 * Badge de la campana: **notificaciones sin leer**.
 *
 * En live el número es el `unreadCount` de `GET /notifications` (contado por el
 * server sobre todo el perfil, no sólo la página). En dataset sigue siendo el
 * guion (`unreadCount(state)`), que es el comportamiento de siempre: sin sesión
 * no hay backend que contar.
 *
 * Antes el modo live contaba los pings pendientes: un match o un mensaje no
 * movían la campana. Ahora cada aviso persistido suma, y `POST
 * /notifications/read` la apaga.
 */
export function bellBadgeCount(state: DemoState, liveUnread: number): number {
  return state.source === 'live' ? liveUnread : unreadCount(state);
}

/** Ping disponible: sin pausa, visible, no bloqueado, no enviado ni matcheado. */
export function canPing(state: DemoState, id: string): boolean {
  if (state.ghost || state.blocked.includes(id)) {
    return false;
  }
  if (state.pingsSent.includes(id) || state.matches.includes(id)) {
    return false;
  }
  return visibleProfiles(state).some((profile) => profile.id === id);
}

/** Motivo de bloqueo del ping como clave de copy, o `null` si puede enviarse. */
export function pingBlockedReason(state: DemoState, id: string): string | null {
  if (state.ghost) {
    return 'ping.blocked.paused';
  }
  if (state.blocked.includes(id)) {
    return 'ping.blocked.blocked';
  }
  if (state.matches.includes(id)) {
    return 'ping.blocked.matched';
  }
  if (state.pingsSent.includes(id)) {
    return 'ping.blocked.sent';
  }
  return null;
}

/** Envío de mensajes habilitado en el chat abierto. */
export function canSendInChat(state: DemoState): boolean {
  const chatId = state.chatId;
  if (chatId === null || state.typing !== null) {
    return false;
  }
  return state.matches.includes(chatId) && !state.blocked.includes(chatId);
}

/** Revelación mutua: hace falta que ambos lados hayan revelado. */
export function isRevealed(state: DemoState, id: string): boolean {
  return state.revealedByMe.includes(id) && state.revealedByPeer.includes(id);
}

export function isRevealedByMe(state: DemoState, id: string): boolean {
  return state.revealedByMe.includes(id);
}

/** Estado de render del avatar: `clear` sólo tras revelación mutua. */
export function avatarState(state: DemoState, id: string): AvatarRenderState {
  return isRevealed(state, id) ? 'clear' : 'blurred';
}

export type DotPosition = { x: number; y: number };

/**
 * Posición normalizada (0..1) de un perfil en radar y mapa: proyección
 * compartida del contrato (state-machine.md §6), sin azar.
 */
export function projectProfile(profile: UiProfile, radiusM: number): DotPosition {
  const ratio = radiusM <= 0 ? 1 : Math.min(profile.distanceM / radiusM, 1);
  const r = 0.42 * ratio;
  const radians = (profile.bearingDeg * Math.PI) / 180;
  return { x: 0.5 + Math.sin(radians) * r, y: 0.5 - Math.cos(radians) * r };
}

/** El perfil propio queda fuera del descubrimiento en modo fantasma (F-8). */
export function selfVisibleInDiscovery(state: DemoState): boolean {
  return !state.ghost;
}
