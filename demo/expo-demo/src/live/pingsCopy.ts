/**
 * Copy de la bandeja de pings.
 *
 * Vive acá y no en `demo/shared/copy.json` por la misma razón que `liveCopy` y
 * `mapCopy`: agregar claves al catálogo mueve el `datasetId` del artefacto
 * publicado (dataset y golden). Estos textos son del flujo real de pings, que no
 * existe en el artefacto mock.
 *
 * Lo que **sí** se reutiliza del catálogo por `fmt()` es lo que ya estaba:
 * `ping.accept`, `ping.reject`, `ping.inboxTitle`, `ping.sentTitle`,
 * `ping.inboxEmpty`, `ping.sent`, `ping.sentStatus`, `notif.ping` (el toast) y
 * `intention.*`.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const pingsCopy = defineCopy({
  es: {
    tabInbox: 'Recibidos',
    tabSent: 'Enviados',
    refresh: 'Actualizar',
    liveHint: 'En vivo: el backend resuelve cada ping y avisa el match.',

    statusPending: 'Pendiente',
    statusAccepted: 'Match creado',
    statusRejected: 'Rechazado',
    statusExpired: 'Vencido',

    inboxEmptyLive: 'Todavía no te llegó ningún ping en esta sesión.',
    sentEmptyLive: 'Todavía no enviaste pings en esta sesión.',
    matchCreated: 'Match creado con {name}',

    send: 'Enviar ping',
    sending: 'Enviando…',
    sendPending: 'Ping enviado. Esperando respuesta.',
    guestNote: 'Sesión de invitado: no hay un perfil propio con el que enviar pings.',

    notifLive: 'Ping de {name}',

    errorDuplicate: 'Ya le mandaste un ping a este perfil. Esperá la respuesta.',
    errorExpired: 'Ese ping venció. Podés mandar uno nuevo.',
    errorResolved: 'Ese ping ya estaba resuelto.',
    errorForbidden: 'No podés resolver ese ping.',
    errorTarget: 'Ese perfil ya no está disponible.',
    errorRate: 'Mandaste demasiados pings seguidos. Esperá un momento.',
    errorNetwork: 'No se pudo hablar con la API. Probá de nuevo.',
    errorSession: 'La sesión se cerró: volvé a abrirla para seguir usando pings.',
    errorGeneric: 'No se pudo completar la acción ({code}).',
  },
  en: {
    tabInbox: 'Inbox',
    tabSent: 'Sent',
    refresh: 'Refresh',
    liveHint: 'Live: the backend resolves each ping and announces the match.',

    statusPending: 'Pending',
    statusAccepted: 'Match created',
    statusRejected: 'Rejected',
    statusExpired: 'Expired',

    inboxEmptyLive: 'No ping has reached you in this session yet.',
    sentEmptyLive: 'You have not sent any pings in this session.',
    matchCreated: 'Match created with {name}',

    send: 'Send ping',
    sending: 'Sending…',
    sendPending: 'Ping sent. Waiting for a reply.',
    guestNote: 'Guest session: there is no profile of your own to send pings with.',

    notifLive: 'Ping from {name}',

    errorDuplicate: 'You already sent a ping to this profile. Wait for the reply.',
    errorExpired: 'That ping expired. You can send a new one.',
    errorResolved: 'That ping was already resolved.',
    errorForbidden: 'You cannot resolve that ping.',
    errorTarget: 'That profile is no longer available.',
    errorRate: 'You sent too many pings in a row. Wait a moment.',
    errorNetwork: 'Could not reach the API. Try again.',
    errorSession: 'The session closed: open it again to keep using pings.',
    errorGeneric: 'Could not complete the action ({code}).',
  },
});

export type PingsCopyKey = keyof typeof pingsCopy.es;

/** Texto de pings: locale activo → ES → `[key]`. */
export const pingText = copyText(pingsCopy);
