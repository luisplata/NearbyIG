/**
 * Copy del chat real.
 *
 * Vive acá y no en `demo/shared/copy.json` por la misma razón que `liveCopy`,
 * `pingsCopy` y `mapCopy`: el catálogo es la fuente del artefacto publicado y de
 * su golden, y agregar claves mueve su `datasetId`. Estos textos son de la
 * conversación real, que no existe en ese artefacto.
 *
 * Lo que sí se reutiliza por `fmt()` es lo que ya estaba: `chat.typing`,
 * `chat.blockedNotice`, `chat.self.*`, `profile.report`, `profile.block`.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const chatCopy = defineCopy({
  es: {
    /** Etiqueta del tab principal. El overlay sigue siendo `pings` en el reducer. */
    navChat: 'Chat',
    title: 'Chat',

    segConversations: 'Conversaciones',
    hintConversations:
      'Abrí una conversación para chatear. Los pings viven en Recibidos y Enviados.',
    segInbox: 'Recibidos',
    segSent: 'Enviados',

    tabMatches: 'Matches',
    matchesHint: 'Matches reales de esta sesión: abrí uno para conversar.',
    matchesEmpty:
      'Todavía no hay matches. Mandá un ping y, cuando la otra persona lo acepte, la conversación aparece acá.',
    matchesEmptyCta: 'Buscar gente',
    matchNoMessages: 'Match creado. Todavía no hay mensajes.',
    matchYouPrefix: 'Vos: ',
    unreadA11y: '{count} mensajes sin leer',
    openChat: 'Abrir chat',
    opening: 'Abriendo…',

    conversationEmpty: 'Match creado. Escribí el primer mensaje.',
    loading: 'Cargando conversación…',
    loadingMore: 'Cargando mensajes…',
    loadMore: 'Cargar mensajes nuevos',
    refreshMatches: 'Actualizar',

    placeholder: 'Escribí un mensaje…',
    send: 'Enviar',
    sending: 'enviando…',
    failed: 'no se pudo enviar',
    retry: 'Reintentar',
    readError: 'No se pudieron marcar los mensajes como leídos ({code}).',

    errorBlocked: 'El chat está bloqueado con este perfil.',
    errorMatchNotFound: 'Ese match ya no existe.',
    errorMatchClosed: 'Ese match está cerrado.',
    errorValidation: 'El mensaje no es válido: escribí algo antes de enviar.',
    errorRate: 'Mandaste demasiados mensajes seguidos. Esperá un momento.',
    errorNetwork: 'No se pudo hablar con la API. Probá de nuevo.',
    errorSession: 'La sesión se cerró: volvé a abrirla para seguir chateando.',
    errorGeneric: 'No se pudo completar la acción ({code}).',
  },
  en: {
    navChat: 'Chat',
    title: 'Chat',

    segConversations: 'Conversations',
    hintConversations: 'Open a conversation to chat. Pings live in Inbox and Sent.',
    segInbox: 'Inbox',
    segSent: 'Sent',

    tabMatches: 'Matches',
    matchesHint: 'Real matches in this session: open one to chat.',
    matchesEmpty:
      'No matches yet. Send a ping and, when the other person accepts it, the conversation appears here.',
    matchesEmptyCta: 'Find people',
    matchNoMessages: 'Match created. No messages yet.',
    matchYouPrefix: 'You: ',
    unreadA11y: '{count} unread messages',
    openChat: 'Open chat',
    opening: 'Opening…',

    conversationEmpty: 'Match created. Write the first message.',
    loading: 'Loading conversation…',
    loadingMore: 'Loading messages…',
    loadMore: 'Load new messages',
    refreshMatches: 'Refresh',

    placeholder: 'Write a message…',
    send: 'Send',
    sending: 'sending…',
    failed: 'could not send',
    retry: 'Retry',
    readError: 'Could not mark messages as read ({code}).',

    errorBlocked: 'Chat is blocked with this profile.',
    errorMatchNotFound: 'That match no longer exists.',
    errorMatchClosed: 'That match is closed.',
    errorValidation: 'The message is not valid: write something before sending.',
    errorRate: 'You sent too many messages in a row. Wait a moment.',
    errorNetwork: 'Could not reach the API. Try again.',
    errorSession: 'The session closed: open it again to keep chatting.',
    errorGeneric: 'Could not complete the action ({code}).',

    'unreadA11y.one': '{count} unread message',
    'unreadA11y.other': '{count} unread messages',
  },
});

export type ChatCopyKey = keyof typeof chatCopy.es;

/** Texto del chat: locale activo → ES → `[key]`. */
export const chatText = copyText(chatCopy);
