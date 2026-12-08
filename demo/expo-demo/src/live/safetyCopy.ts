/**
 * Copy de privacidad de la sesión (Sprint 5): fantasma real, bloqueos,
 * reportes, notificaciones y reset propio.
 *
 * **Por qué acá y no en `demo/shared/copy.json`.** Mismo motivo que `liveCopy`,
 * `pingsCopy` y `prefsCopy`: el catálogo compartido alimenta el `datasetId` del
 * artefacto publicado (dataset y golden). Estos textos son del flujo live, que
 * no existe en ese artefacto.
 *
 * Lo que **sí** se reutiliza por `fmt()` es lo que ya estaba: `settings.ghost`
 * (nombre del switch), `safety.unblock`, `safety.blocked`, `safety.unblocked`,
 * `profile.block`, `profile.report`, `notif.title`, `notif.markRead` y
 * `notif.markAllRead` (el botón del dataset sigue diciendo "Marcar todo leído";
 * el live usa su propio texto porque es una action del server).
 */
import { copyText, defineCopy } from '../i18n/copy';

export const safetyCopy = defineCopy({
  es: {
    // Fantasma real (el banner del dataset sigue con `settings.ghostOn`).
    ghostLiveOn: 'Oculto: tu perfil no aparece para los demás; vos sí los ves.',
    ghostLiveOff: 'Visible: tu perfil aparece en el descubrimiento de los demás.',
    ghostError: 'No se pudo cambiar la visibilidad ({code}).',
    ghostPending: 'Cambiando visibilidad…',

    // Bloqueos.
    block: 'Bloquear',
    blocked: 'Bloqueado',
    report: 'Reportar',
    blockError: 'No se pudo bloquear ({code}).',
    unblockError: 'No se pudo desbloquear ({code}).',
    blockListTitle: 'Bloqueados',
    blockListEmpty: 'No bloqueaste a nadie en esta sesión.',
    blockListLiveHint:
      'Un bloqueo también oculta al otro lado y corta los pings y la escritura del chat.',

    // Reportes.
    reportNote:
      'El reporte se registra en el backend. No bloquea a la persona: para eso está "Bloquear".',
    reportDone: 'Reporte enviado. Gracias por avisar.',
    reportAlready: 'Ya reportaste este perfil en esta sesión.',
    reportError: 'No se pudo enviar el reporte ({code}).',
    reasonSpam: 'Spam',
    reasonHarassment: 'Acoso',
    reasonInappropriate: 'Contenido inapropiado',
    reasonImpersonation: 'Suplantación de identidad',
    reasonOther: 'Otro',

    // Reset propio (el global sigue fuera de la UI).
    resetSelf: 'Cerrar mi sesión y limpiar mis datos',
    resetSelfHint:
      'Cierra tu sesión de la demo y borra tus bloqueos, reportes y notificaciones. Volvés a elegir zona.',
    resetSelfConfirm:
      '¿Cerrar tu sesión y borrar tus bloqueos, reportes y notificaciones? El catálogo no se toca.',
    resetSelfDone: 'Sesión cerrada y datos propios borrados.',
    resetSelfError: 'No se pudo cerrar la sesión ({code}).',

    // Campana real.
    notifLive: 'Marcar todas como leídas',
    notifLiveHint:
      'Avisos guardados por el backend. El badge cuenta las no leídas de todo tu perfil.',
    notifUnread: '{count} sin leer',
    notifPing: 'Ping de {name}',
    notifMatch: 'Match con {name}',
    notifMessage: 'Mensaje de {name}',
    notifOpenPings: 'Ver bandeja',
    notifRead: 'Marcar leída',
    notifEmpty: 'Todavía no hay avisos en esta sesión.',
    notifError: 'No se pudieron leer las notificaciones ({code}).',

    // Errores por código (bloqueos y reportes).
    errorGuest: 'Sos invitado: no hay un perfil propio con el que hacer esto.',
    errorTarget: 'Ese perfil ya no está disponible.',
    errorValidation: 'El pedido no pasó la validación del server.',
    errorSession: 'La sesión se cerró: volvé a abrirla.',
    errorBlocked: 'Hay un bloqueo de por medio: no se puede hacer eso.',
    errorRate: 'Demasiadas acciones seguidas. Esperá un momento.',
    errorNetwork: 'No se pudo hablar con la API. Probá de nuevo.',
    errorGeneric: 'No se pudo completar la acción ({code}).',
  },
  en: {
    ghostLiveOn: 'Hidden: your profile does not appear to others; you still see them.',
    ghostLiveOff: 'Visible: your profile appears in other people’s discovery.',
    ghostError: 'Could not change visibility ({code}).',
    ghostPending: 'Changing visibility…',

    block: 'Block',
    blocked: 'Blocked',
    report: 'Report',
    blockError: 'Could not block ({code}).',
    unblockError: 'Could not unblock ({code}).',
    blockListTitle: 'Blocked',
    blockListEmpty: 'You have not blocked anyone in this session.',
    blockListLiveHint:
      'A block also hides you from the other side and cuts pings and chat writing.',

    reportNote:
      'The report is recorded in the backend. It does not block the person: use "Block" for that.',
    reportDone: 'Report sent. Thanks for letting us know.',
    reportAlready: 'You already reported this profile in this session.',
    reportError: 'Could not send the report ({code}).',
    reasonSpam: 'Spam',
    reasonHarassment: 'Harassment',
    reasonInappropriate: 'Inappropriate content',
    reasonImpersonation: 'Impersonation',
    reasonOther: 'Other',

    resetSelf: 'Close my session and clear my data',
    resetSelfHint:
      'Closes your demo session and deletes your blocks, reports and notifications. You will choose a zone again.',
    resetSelfConfirm:
      'Close your session and delete your blocks, reports and notifications? The catalog is untouched.',
    resetSelfDone: 'Session closed and your data deleted.',
    resetSelfError: 'Could not close the session ({code}).',

    notifLive: 'Mark all as read',
    notifLiveHint:
      'Notifications stored by the backend. The badge counts the unread ones across your profile.',
    notifUnread: '{count} unread',
    notifPing: 'Ping from {name}',
    notifMatch: 'Match with {name}',
    notifMessage: 'Message from {name}',
    notifOpenPings: 'View inbox',
    notifRead: 'Mark as read',
    notifEmpty: 'There are no notifications in this session yet.',
    notifError: 'Could not load notifications ({code}).',

    errorGuest: 'You are a guest: there is no profile of your own to do this with.',
    errorTarget: 'That profile is no longer available.',
    errorValidation: 'The request failed server validation.',
    errorSession: 'The session closed: open it again.',
    errorBlocked: 'A block is in the way: that cannot be done.',
    errorRate: 'Too many actions in a row. Wait a moment.',
    errorNetwork: 'Could not reach the API. Try again.',
    errorGeneric: 'Could not complete the action ({code}).',

    'notifUnread.one': '{count} unread',
    'notifUnread.other': '{count} unread',
  },
});

export type SafetyCopyKey = keyof typeof safetyCopy.es;

/** Texto del copy de seguridad: locale activo → ES → `[key]`. */
export const safetyText = copyText(safetyCopy);

/** Motivo del contrato → clave de copy del motivo. */
const REASON_KEYS = {
  spam: 'reasonSpam',
  harassment: 'reasonHarassment',
  inappropriate: 'reasonInappropriate',
  impersonation: 'reasonImpersonation',
  other: 'reasonOther',
} as const satisfies Record<string, SafetyCopyKey>;

export function reasonText(reason: keyof typeof REASON_KEYS): string {
  return safetyText(REASON_KEYS[reason]);
}
