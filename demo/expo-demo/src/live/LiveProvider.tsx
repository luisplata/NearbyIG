import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { fixtures } from '../generated/fixtures';
import { getSoundEngine } from '../sound/engine';
import { useDemo } from '../state/DemoProvider';
import type { DemoStore } from '../state/store';

import {
  clearStoredApi,
  isHttpBaseUrl,
  normalizeBaseUrl,
  readLiveSettings,
  readRuntimeApiBase,
  readRuntimeZone,
  readStoredVisibility,
  writeStoredVisibility,
  writeStoredZone,
  type LiveSettings,
} from './config';
import {
  isNetworkOnline,
  reportNetworkResult,
  subscribeVisibility,
} from './connectivity';
import {
  createLiveController,
  type BlockResult,
  type EventSourceLike,
  type LiveActionResult,
  type LiveController,
  type LoginResult,
  type MarkReadResult,
  type OpenChatResult,
  type PingResult,
  type SendMessageResult,
} from './controller';
import type { ProfileUpdate } from './api';
import { requestPoint } from './requestPoint';
import { clearSession, loadSession } from './sessionStore';
import { toBlockRows, type BlockRow } from './safety';
import { toMatchRows, type MatchRow } from './chat';
import { toNotificationRows, type NotificationRow } from './notifications';
import { pendingCount, toPingRows } from './pings';
import type { PingRow } from './pings';
import { showOnline as computeShowOnline } from './status';
import { useConnectivity } from './useConnectivity';
import {
  emptyLiveState,
  type LiveChatState,
  type LiveState,
  type ReportReason,
  type Visibility,
} from './types';

/**
 * Puente entre el controlador live (puro) y React.
 *
 * Es lo único que conoce las dos mitades: cuando el controlador publica un
 * catálogo, el provider llama `store.setCatalog(...)`; cuando el usuario cambia
 * los filtros en el reducer, el provider los empuja al controlador. El
 * controlador no sabe que existe un store y el reducer no sabe que existe una
 * red: si el modo live desapareciera, la demo mock seguiría igual.
 *
 * **Arranque.** La sesión arranca sola, pero sólo si ya hay una zona elegida
 * (persistida de una visita anterior). Sin zona, el controlador queda en
 * `needs-zone` y la UI pregunta: el mapa/lista siguen con el dataset del build.
 * La ubicación **no** se pide al montar; se pide desde el botón.
 */

export type LiveBinding = {
  /** `false` si el build no tiene base de API configurada. */
  available: boolean;
  settings: LiveSettings | null;
  state: LiveState;
  /** Hay una sesión abierta (viva o degradada a polling). */
  enabled: boolean;
  /** Sin conexión del device. Es estado de red, no de sesión: no toca `state`. */
  offline: boolean;
  /**
   * ¿Se puede afirmar presencia viva? `source==='live'` + sesión viva + device
   * online. Con `false` la UI oculta el punto verde, el token "en línea", el
   * filtro "sólo en línea" queda deshabilitado y los contadores no hablan de
   * presencia.
   */
  showOnline: boolean;
  /** `true` si el build tiene Google Client ID: la UI muestra el login. */
  authRequired: boolean;
  /** Client ID público de Google (web), o cadena vacía si no está configurado. */
  googleClientId: string;
  /** `POST /auth/google`: abre sesión real con el ID token que devuelve Google. */
  loginWithGoogle: (idToken: string) => Promise<LoginResult>;
  /** `PATCH /me`: onboarding/edición del perfil propio. */
  updateMe: (patch: ProfileUpdate) => Promise<LiveActionResult>;
  /** `POST /me/photo`: sube la foto de perfil (base64). */
  uploadPhoto: (data: string) => Promise<LiveActionResult>;
  /** Cierra la sesión de cuenta y borra el storage local. */
  logout: () => Promise<void>;
  /** `DELETE /me`: elimina la cuenta y deja la UI sin sesión. */
  deleteAccount: () => Promise<LiveActionResult>;
  /** Abre (o reintenta abrir) la sesión con la zona ya elegida. */
  enable: () => Promise<void>;
  /** El gesto "Usar mi ubicación": un solo pedido, sin seguimiento. */
  requestLocation: () => Promise<void>;
  /** Elige la zona demo (CDMX/Bogotá). Recrea la sesión si cambia de región. */
  chooseZone: (zoneKey: string) => Promise<void>;
  openZoneSheet: () => void;
  dismissZoneSheet: () => void;
  refresh: () => Promise<void>;
  /**
   * Refresh completo del modo live (presencia + discovery + matches + pings +
   * notificaciones). Es el que dispara el pull-to-refresh y el botón del header.
   */
  refreshAll: () => Promise<void>;
  refreshRows: () => Promise<void>;
  claim: (slot: number) => Promise<LiveActionResult>;
  takeover: (slot: number) => Promise<LiveActionResult>;
  /** Bandejas ya adaptadas a filas de UI, más nuevo primero. */
  pings: { inbox: PingRow[]; sent: PingRow[]; pending: number; error: string | null };
  refreshPings: () => Promise<void>;
  sendPing: (targetProfileId: string) => Promise<PingResult>;
  acceptPing: (pingId: string) => Promise<PingResult>;
  rejectPing: (pingId: string) => Promise<PingResult>;
  /** Visibilidad vigente en el server (`ghost` = online pero invisible). */
  visibility: Visibility;
  setVisibility: (visibility: Visibility) => Promise<LiveActionResult>;
  /** Bloqueos propios ya adaptados, con el otro proyectado. */
  blocks: BlockRow[];
  block: (profileId: string) => Promise<BlockResult>;
  unblock: (profileId: string) => Promise<BlockResult>;
  /** Reportes enviados en esta sesión (acuse local, el contrato no los lista). */
  reported: string[];
  report: (profileId: string, reason: ReportReason) => Promise<LiveActionResult>;
  blockError: string | null;
  reportError: string | null;
  /** Campana real (`GET /notifications`) ya adaptada. */
  notifications: NotificationRow[];
  unreadCount: number;
  notificationError: string | null;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: (notificationIds?: readonly string[]) => Promise<MarkReadResult>;
  /** Bandeja de matches ya adaptada (preview y no leídos incluidos). */
  matches: MatchRow[];
  matchesError: string | null;
  refreshMatches: () => Promise<void>;
  /** Conversación abierta. `null` = la pantalla de chat muestra el guion mock. */
  chat: LiveChatState | null;
  openChat: (matchId: string) => Promise<OpenChatResult>;
  /**
   * Abre la conversación con un perfil. Busca el match en la foto vigente y, si
   * todavía no está (el match acaba de crearse), pide la bandeja una vez. Es el
   * gesto de "Abrir chat" desde una tarjeta, donde lo único que hay es el peer.
   */
  openChatWithPeer: (profileId: string) => Promise<OpenChatResult>;
  closeChat: () => void;
  loadMoreMessages: () => Promise<void>;
  refreshChat: () => Promise<void>;
  sendChatMessage: (
    matchId: string,
    body: string,
    clientMessageId?: string,
  ) => Promise<SendMessageResult>;
  /** Reset propio (`POST /demo/reset/self`): cierra la sesión y limpia lo propio. */
  resetSelf: () => Promise<LiveActionResult>;
};

const LiveContext = createContext<LiveBinding | null>(null);

/** `EventSource` real, o `null` si el runtime no lo tiene (⇒ polling). */
function defaultEventSource(url: string): EventSourceLike | null {
  const ctor = (globalThis as { EventSource?: new (target: string) => unknown }).EventSource;
  if (ctor === undefined) {
    return null;
  }
  return new ctor(url) as unknown as EventSourceLike;
}

/**
 * ¿La pestaña está a la vista? Sin `document` (nativo) no hay pestaña que
 * esconder: se asume visible, y `subscribeVisibility` de todos modos es no-op.
 */
function pageVisible(): boolean {
  const doc = (globalThis as { document?: { visibilityState?: string } }).document;
  return doc === undefined || doc.visibilityState !== 'hidden';
}

export type LiveProviderProps = {
  store: DemoStore;
  children: ReactNode;
  /** Inyectable en tests; en la app es el `EventSource` del navegador. */
  createEventSource?: (url: string) => EventSourceLike | null;
  /**
   * `false` apaga el arranque automático (tests de render o una pantalla que
   * quiera decidir cuándo abrir la sesión). En la app siempre arranca.
   */
  autoStart?: boolean;
};

export function LiveProvider({
  store,
  children,
  createEventSource,
  autoStart = true,
}: LiveProviderProps) {
  // `EXPO_PUBLIC_*` se inlinea al compilar: el acceso tiene que ser estático.
  // El override de runtime (`?api=` y storage) entra después, en `config`.
  // La región no entra: sale de la zona elegida (`cdmx → mx`, `bogota → co`).
  //
  // Se resuelve una sola vez y se guarda todo lo que el controlador necesita para
  // auto-reparar: el origen de la base en uso y la base del build a la que volver
  // si el override guardado ya no resuelve. Leer dos veces la resolución repetiría
  // la escritura del `?api=` en storage.
  const runtime = useMemo(() => {
    const buildUrl = process.env.EXPO_PUBLIC_API_URL;
    const resolved = readRuntimeApiBase(buildUrl);
    return {
      settings: readLiveSettings(resolved?.raw),
      origin: resolved?.origin ?? null,
      buildBase: isHttpBaseUrl(buildUrl) ? normalizeBaseUrl(buildUrl) : null,
    };
  }, []);
  const settings = runtime.settings;

  /**
   * Zona persistida de una visita anterior. Se lee **una vez**, antes de crear
   * el controlador: es el arranque sin gesto que no adivina la ciudad.
   */
  const [initialZone] = useState<string | null>(() => readRuntimeZone());

  /**
   * Visibilidad persistida. Es la elección del usuario, no el estado del server:
   * viaja al controlador para reaplicarla en el primer `PUT /presence` de la
   * sesión, porque una sesión nueva nace `visible`.
   */
  const [initialVisibility] = useState<Visibility>(() => readStoredVisibility());

  // `EXPO_PUBLIC_*` se inlinea al compilar: acceso estático, sin destructuring.
  const googleClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ?? '';
  const authRequired = googleClientId !== '' && settings !== null;

  const [controller] = useState<LiveController>(() =>
    createLiveController({
      settings,
      // Auto-reparación de un override muerto: el controlador sólo la intenta si
      // la base en uso vino del storage, y borra esa clave al descartarla. En un
      // runtime sin storage del navegador el origen es `env` y no se repara nada.
      apiBaseOrigin: runtime.origin,
      buildApiBase: runtime.buildBase,
      clearStoredApi,
      initialZoneKey: initialZone,
      initialVisibility,
      onZoneChange: writeStoredZone,
      onVisibilityChange: writeStoredVisibility,
      createEventSource: createEventSource ?? defaultEventSource,
      // Sin extensión a propósito: Metro resuelve `requestPoint.native.ts` en
      // android/ios y `requestPoint.ts` en web (design A2). El paquete nativo
      // queda inalcanzable desde el bundle publicado por construcción.
      requestPoint,
      // El usuario puede copiar estos logs cuando algo no cuadra. Sin coordenadas.
      log: (message) => console.info(message),
      onCatalog: (profiles, source) => {
        store.setCatalog(profiles === null ? fixtures.profiles : profiles, source);
      },
      // Un ping nuevo usa el mismo host de toasts del guion: una sola pila de
      // avisos y el mismo timer de 4 s.
      onNewPings: () => store.pushToast('notif.ping'),
      // Los eventos del contrato son el único punto donde SSE y polling
      // convergen: el motor de sonido deduce por id, así que reenviar un frame
      // no suena dos veces.
      onEvents: (events, selfId) => getSoundEngine().handleLiveEvents(events, selfId),
      // Sin `navigator.onLine` (nativo) el latido es el único probe de red: en
      // web esto es no-op porque ahí manda el navegador.
      onNetworkProbe: reportNetworkResult,
    }),
  );

  const live = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const { state } = useDemo();
  const filters = state.filters;

  /**
   * La red se lee una vez acá: `offline` sale del store de conectividad y
   * `showOnline` se deriva con la misma regla para toda la UI. Una sola
   * definición de la verdad; las pantallas no la recalculan.
   */
  const offline = !useConnectivity();
  const showOnline = computeShowOnline(state.source, live, offline);

  /**
   * **Red y foco: un solo efecto.** El controlador no conoce el DOM; acá se le
   * espeja el estado del store y se le avisa cuando la pestaña vuelve a primer
   * plano. Sin conexión se cortan latido, stream, polling y bandejas sin tocar
   * la sesión (D7); al volver, `resumePresence()` re-registra en el acto.
   *
   * Volver a la pestaña es el mismo gesto: una presencia de más de 12 s ya venció
   * mientras el usuario estaba afuera, y sin el `PUT` el radar ajeno lo daría por
   * ido. El guard es deliberado: pestaña oculta o device sin conexión no
   * escriben presencia — ese `PUT` sólo sumaría fallos.
   */
  useEffect(() => {
    controller.setNetworkOnline(!offline);
    return subscribeVisibility(() => {
      if (!pageVisible() || !isNetworkOnline()) {
        return;
      }
      void controller.resumePresence();
    });
  }, [controller, offline]);

  /**
   * **Default: live cuando el build tiene API.** El dataset del build no es una
   * elección visible: es el catálogo con el que la app arranca y al que vuelve
   * si la API no responde. El `EventSource`/fetch reales se abren acá y no en un
   * chip, así que no hay forma de quedar en un modo que nadie pidió.
   */
  const enable = useCallback(async () => {
    await controller.start();
  }, [controller]);

  useEffect(() => {
    if (!autoStart || settings === null) {
      return;
    }
    // Una cuenta persistida se restaura antes de decidir el login. La demo por
    // slots no se persiste: su sesión es efímera.
    void (async () => {
      const stored = await loadSession();
      if (stored !== null) {
        void controller.resume(stored);
        return;
      }
      // Con Google configurado la sesión no arranca sola: el login decide si hay
      // cuenta o si el usuario entra como demo.
      if (authRequired) {
        return;
      }
      void enable();
    })();
  }, [autoStart, enable, settings, authRequired, controller]);

  useEffect(() => {
    return () => {
      void controller.stop();
    };
  }, [controller]);

  /** Con sesión abierta: `live`, `polling` o el `connecting` del arranque. */
  const enabled =
    live.status === 'live' || live.status === 'polling' || live.status === 'connecting';

  useEffect(() => {
    if (!enabled) {
      return;
    }
    controller.setFilters(filters);
  }, [controller, enabled, filters]);

  const refresh = useCallback(async () => {
    await controller.refresh();
  }, [controller]);

  const refreshAll = useCallback(async () => {
    await controller.refreshAll();
  }, [controller]);

  const requestLocation = useCallback(async () => {
    await controller.requestLocation();
  }, [controller]);

  const chooseZone = useCallback(
    async (zoneKey: string) => {
      await controller.chooseZone(zoneKey);
    },
    [controller],
  );

  const openZoneSheet = useCallback(() => {
    controller.openZoneSheet();
  }, [controller]);

  const dismissZoneSheet = useCallback(() => {
    controller.dismissZoneSheet();
  }, [controller]);

  const refreshRows = useCallback(async () => {
    await controller.refreshRows();
  }, [controller]);

  const claim = useCallback(async (slot: number) => controller.claim(slot), [controller]);
  const takeover = useCallback(async (slot: number) => controller.takeover(slot), [controller]);

  const refreshPings = useCallback(async () => {
    await controller.refreshPings();
  }, [controller]);
  const sendPing = useCallback(
    async (targetProfileId: string) => controller.sendPing(targetProfileId),
    [controller],
  );
  const acceptPing = useCallback(async (pingId: string) => controller.acceptPing(pingId), [
    controller,
  ]);
  const rejectPing = useCallback(async (pingId: string) => controller.rejectPing(pingId), [
    controller,
  ]);
  const setVisibility = useCallback(
    async (visibility: Visibility) => controller.setVisibility(visibility),
    [controller],
  );
  const block = useCallback(async (profileId: string) => controller.block(profileId), [
    controller,
  ]);
  const unblock = useCallback(async (profileId: string) => controller.unblock(profileId), [
    controller,
  ]);
  const report = useCallback(
    async (profileId: string, reason: ReportReason) => controller.report(profileId, reason),
    [controller],
  );
  const refreshNotifications = useCallback(async () => {
    await controller.refreshNotifications();
  }, [controller]);
  const markNotificationsRead = useCallback(
    async (notificationIds?: readonly string[]) =>
      controller.markNotificationsRead(notificationIds),
    [controller],
  );
  const resetSelf = useCallback(async () => controller.resetSelf(), [controller]);
  const refreshMatches = useCallback(async () => {
    await controller.refreshMatches();
  }, [controller]);
  const openChat = useCallback(async (matchId: string) => controller.openChat(matchId), [
    controller,
  ]);
  const openChatWithPeer = useCallback(
    async (profileId: string) => {
      const find = (): string | null =>
        controller
          .getState()
          .matches.find((item) => item.peer.profileId === profileId)?.match.id ?? null;
      let matchId = find();
      if (matchId === null) {
        await controller.refreshMatches();
        matchId = find();
      }
      if (matchId === null) {
        return { ok: false, code: 'MATCH_NOT_FOUND' };
      }
      return controller.openChat(matchId);
    },
    [controller],
  );
  const closeChat = useCallback(() => controller.closeChat(), [controller]);
  const loadMoreMessages = useCallback(async () => {
    await controller.loadMoreMessages();
  }, [controller]);
  const refreshChat = useCallback(async () => {
    await controller.refreshChat();
  }, [controller]);
  const sendChatMessage = useCallback(
    async (matchId: string, body: string, clientMessageId?: string) => {
      const result = await controller.sendChatMessage(matchId, body, clientMessageId);
      // Sonido de "enviado" sólo con el acuse del server: la burbuja optimista
      // que falla después no tiene que haber sonado.
      if (result.ok) {
        getSoundEngine().sent();
      }
      return result;
    },
    [controller],
  );

  const blocks = useMemo(() => toBlockRows(live.blocks), [live.blocks]);
  const notifications = useMemo(
    () => toNotificationRows(live.notifications),
    [live.notifications],
  );
  const matches = useMemo(
    () => toMatchRows(live.matches, live.session?.profileId ?? null),
    [live.matches, live.session?.profileId],
  );

  /**
   * Bandejas adaptadas. Se memoiza por referencia de `state.pings` /
   * `state.sentPings`: el controlador las reemplaza enteras en cada foto, así
   * que no hay re-render por un array nuevo en cada render de React.
   */
  const inbox = useMemo(() => toPingRows(live.pings, 'inbox'), [live.pings]);
  const sent = useMemo(() => toPingRows(live.sentPings, 'sent'), [live.sentPings]);
  const pings = useMemo(
    () => ({ inbox, sent, pending: pendingCount(inbox), error: live.pingError }),
    [inbox, sent, live.pingError],
  );

  return (
    <LiveContext.Provider
      value={{
        available: settings !== null,
        settings,
        state: live,
        enabled,
        offline,
        showOnline,
        enable,
        authRequired,
        googleClientId,
        loginWithGoogle: (idToken) => controller.loginWithGoogle(idToken),
        updateMe: (patch) => controller.updateMe(patch),
        uploadPhoto: (data) => controller.uploadPhoto(data),
        logout: async () => {
          clearSession();
          await controller.stop();
        },
        deleteAccount: () => controller.deleteAccount(),
        requestLocation,
        chooseZone,
        openZoneSheet,
        dismissZoneSheet,
        refresh,
        refreshAll,
        refreshRows,
        claim,
        takeover,
        pings,
        refreshPings,
        sendPing,
        acceptPing,
        rejectPing,
        visibility: live.visibility,
        setVisibility,
        blocks,
        block,
        unblock,
        reported: live.reported,
        report,
        blockError: live.blockError,
        reportError: live.reportError,
        notifications,
        unreadCount: live.unreadCount,
        notificationError: live.notificationError,
        refreshNotifications,
        markNotificationsRead,
        matches,
        matchesError: live.matchError,
        refreshMatches,
        chat: live.chat,
        openChat,
        openChatWithPeer,
        closeChat,
        loadMoreMessages,
        refreshChat,
        sendChatMessage,
        resetSelf,
      }}
    >
      {children}
    </LiveContext.Provider>
  );
}

export function useLive(): LiveBinding {
  const binding = useContext(LiveContext);
  if (binding === null) {
    throw new Error('useLive() requiere <LiveProvider>.');
  }
  return binding;
}

export { emptyLiveState };
