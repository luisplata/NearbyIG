import type { DemoSource, DiscoveryFilters, UiProfile } from '../state/types';

import { toUiProfiles } from './adapter';
import {
  createLiveApi,
  isNetworkFailure,
  LiveApiError,
  type DiscoveryQuery,
  type FetchLike,
  type LiveApi,
  type PresenceTarget,
  type ProfileUpdate,
} from './api';
import {
  emptyChat,
  mergeChatMessages,
  newClientMessageId,
  optimisticMessage,
  setMessageStatus,
  toMatchRows,
} from './chat';
import { shouldHealApiOverride, type ApiBaseOrigin, type LiveSettings } from './config';
import { applyEvents } from './events';
import type { GeoPoint, GeoRequestOptions, GeoResult } from './geolocation';
import { TRACK_OPTIONS } from './geolocation';
import { newPendingPeers, toPingRows } from './pings';
import { regionForZone } from './regions';
import { clearSession, saveSession } from './sessionStore';
import { movedEnough } from './track';
import {
  emptyLiveState,
  EVENT_TYPES,
  parseEvent,
  type LiveChatMessage,
  type LiveDiagnostics,
  type LiveEvent,
  type LiveLocation,
  type LiveNotice,
  type LiveState,
  type PingStatus,
  type ReportReason,
  type Visibility,
  type ZonePromptCause,
} from './types';
import { createStreamWatchdog, DEFAULT_STALL_MS } from './watchdog';
import { zoneForPoint } from './zones';

/**
 * Controlador de la sesión live. Sin React y sin React Native: todo el I/O pasa
 * por `fetch` inyectable, así los tests lo manejan con un fake y no hay una
 * segunda versión de la lógica en los tests.
 *
 * **Ciclo.** `start()` abre sesión (`POST /auth/demo-session`) **en la región de
 * la zona elegida**, registra la presencia demo de esa zona (`PUT /presence`),
 * pide la primera foto (`GET /discovery` + `GET /demo/profiles`) y abre el
 * stream (`POST /auth/stream-ticket` + `EventSource` sobre `GET /events`).
 *
 * **La zona manda, y no se adivina.** La región nunca sale de una variable de
 * build ni de un default: sale de la zona (`cdmx → mx`, `bogota → co`) que el
 * usuario eligió, que quedó persistida de una visita anterior, o de la zona en
 * la que cae el punto del GPS. Sin zona no hay sesión: el estado queda en
 * `needs-zone` y la UI pregunta. Así no existe el camino "no dio el GPS, abro en
 * CDMX" que mandaba a un usuario de Bogotá a la ciudad equivocada.
 *
 * **El GPS, sólo con gesto.** `start()` no pide la ubicación: `requestLocation()`
 * es el botón "Usar mi ubicación". Pedir la ubicación sin gesto en móvil se
 * rechaza o se ignora, y el usuario ve un error que no llega a leer.
 *
 * **Cambio de región.** Si la zona elegida (o la del punto) es de otra región, la
 * sesión actual no sirve: se cierra (`POST /auth/logout`) y se abre otra en la
 * región correcta. Nunca se manda un punto de Bogotá con una sesión `mx`: el
 * backend deriva la región de la sesión y respondería `fallbackRequired`.
 *
 * **Latido de presencia.** El TTL de presencia del backend es de 12 s y
 * `/discovery` no devuelve nada sin presencia viva ("ver sin ser visto es lo que
 * un ghost no debe poder hacer"). Por eso el latido repite `PUT /presence` cada
 * 8 s (4 s de margen) y, en la misma vuelta, refresca la foto: eso es también el
 * mecanismo que repara cualquier hueco del stream.
 *
 * **Seguimiento de posición.** Con presencia GPS el punto no puede quedar
 * congelado en el que se mandó al tocar "Usar mi ubicación": el controlador
 * relee la posición cada 10 s y, **sólo si se movió 10 m o más**, actualiza
 * `presence`, hace el `PUT` y refresca discovery. El latido sigue siendo dueño
 * del TTL; el seguimiento es dueño del punto. Con menos de 10 m no se gasta ni
 * un request. Ni el seguimiento ni el latido mandan `visibility`: el ghost se
 * mantiene.
 *
 * **Transporte.** SSE es la actualización fina; el polling (`/events/poll` con
 * `cursor`) es el fallback si el navegador no soporta `EventSource`, si el
 * ticket no se puede emitir o si el stream se cae. Los dos caminos aplican los
 * mismos eventos con el mismo dedupe por `seq`, así que degradar no duplica ni
 * pierde: la próxima página de polling arranca en el `cursor` ya aplicado.
 *
 * **Una sola sesión por navegador.** `claim`/`takeover` reemplazan el token y
 * reconectan el stream: el backend revoca la sesión anterior, así que reusar la
 * conexión vieja sólo daría 401.
 *
 * **Falla suave.** Cualquier error de arranque deja `status: 'offline'` y avisa
 * con `onCatalog(null, 'dataset')`: la app vuelve al dataset del build sin
 * romperse. No hay un modo "mock" visible que elegir: el dataset es el piso, no
 * una opción de la UI. Dos latidos fallidos seguidos se tratan igual (la sesión
 * se perdió o la API se cayó), incluso si el stream seguía abierto.
 *
 * **Antes de rendirse, una reparación.** Si la primera llamada falla por red y la
 * base en uso salió del override persistido, ese override se descarta y se
 * reintenta una sola vez contra la base del build (`healApiOverride`). Es la
 * salida de un túnel de demo apagado que quedó guardado: sin esto la UI no tiene
 * cómo volver.
 *
 * **Sin conexión no es una sesión perdida (D7).** Cuando el device queda
 * offline, `setNetworkOnline(false)` cierra el stream y apaga latido, polling,
 * bandejas y seguimiento **sin** tocar `status`/`session`. Mientras dure, los
 * fallos del latido y del transporte no se cuentan: dos fallos seguidos llaman a
 * `degrade()`, que hace logout y deja `session: null`, y un offline de 20 s
 * destruiría una sesión perfectamente viva. Al volver, `resumePresence()` rearma
 * el latido, hace un `PUT /presence` inmediato (la TTL de 12 s ya venció) y
 * reconstruye transporte y bandejas. Una sesión que ya había degradado no se
 * auto-reconecta: sin sesión no hay nada que reanudar y la UI queda con su chip
 * de reintento. En un runtime sin `navigator.onLine` (nativo, fuera de alcance)
 * la vuelta de la red no tiene evento: el próximo gesto del usuario reintenta.
 */

export type EventSourceLike = {
  close(): void;
  addEventListener(type: string, listener: (event: { data?: string }) => void): void;
  onopen: (() => void) | null;
  onerror: ((event?: unknown) => void) | null;
};

export type LiveActionResult = { ok: boolean; code: string | null };

/** Resultado del login real: el cliente decide si abre el onboarding. */
export type LoginResult = {
  ok: boolean;
  code: string | null;
  onboardingRequired: boolean;
};

/**
 * Resultado de una acción de ping. `status` es lo que el server dejó: `pending`
 * al crearlo, `accepted` con `matchId` cuando el otro lado lo acepta. `code` es
 * el `Problem.code` cuando falla (`PING_DUPLICATE`, `PING_EXPIRED`,
 * `PING_RESOLVED`, …).
 */
export type PingResult = {
  ok: boolean;
  code: string | null;
  status: PingStatus | null;
  matchId: string | null;
};

/**
 * Resultado de bloquear. `profileId` es el que el server guardó (debería ser el
 * mismo que se pidió; se devuelve para no asumirlo).
 */
export type BlockResult = {
  ok: boolean;
  code: string | null;
  profileId: string | null;
};

/** Resultado de `POST /notifications/read`. */
export type MarkReadResult = {
  ok: boolean;
  code: string | null;
  marked: number;
};

/** Resultado de abrir una conversación (`GET /matches/{id}/messages`). */
export type OpenChatResult = { ok: boolean; code: string | null };

/** Resultado de mandar un mensaje: `code` es el `Problem.code` cuando falla. */
export type SendMessageResult = { ok: boolean; code: string | null };

const PING_OK = { ok: true, code: null } as const;
const ACTION_OK = { ok: true, code: null } as const;

export type LiveControllerPorts = {
  /** `null` = modo live no configurado en este build. */
  settings: LiveSettings | null;
  /**
   * De dónde salió `settings.baseUrl`. La auto-reparación sólo actúa cuando la
   * base vino de `storage`: un `?api=` es una decisión explícita del usuario.
   */
  apiBaseOrigin?: ApiBaseOrigin | null;
  /**
   * Base del build, normalizada y `http(s)`; `null` si el build no tiene una
   * absoluta. Es el destino del único reintento cuando el override guardado ya
   * no resuelve.
   */
  buildApiBase?: string | null;
  /**
   * Borra el override persistido (la clave `nearbyig.api`). Se llama una
   * sola vez, cuando se descarta por muerto. En un runtime sin storage no hay
   * nada que borrar y el comportamiento no cambia.
   */
  clearStoredApi?: () => void;
  fetchImpl?: FetchLike;
  /** `null` = el runtime no tiene `EventSource`; se usa polling. */
  createEventSource?: (url: string) => EventSourceLike | null;
  /**
   * Punto del navegador. Sólo lo llama `requestLocation()` (el gesto del
   * usuario) y el seguimiento periódico, nunca `start()`. `undefined` = runtime
   * sin DOM (tests). Las opciones las elige el controlador: `TRACK_OPTIONS` para
   * el seguimiento, las del gesto para el toque.
   */
  requestPoint?: (options?: GeoRequestOptions) => Promise<GeoResult>;
  /** Zona persistida de una visita anterior. `null` = todavía no eligió. */
  initialZoneKey?: string | null;
  /**
   * Visibilidad persistida de una visita anterior. La preferencia se reaplica
   * al abrir la sesión: una sesión nueva nace `visible` en el server.
   */
  initialVisibility?: Visibility;
  /** Persiste la visibilidad elegida (`visible`/`ghost`, nunca otra cosa). */
  onVisibilityChange?: (visibility: Visibility) => void;
  /** Persiste la zona elegida o resuelta por GPS (`cdmx`/`bogota`, nunca un punto). */
  onZoneChange?: (zoneKey: string) => void;
  /**
   * Aviso de ping nuevo: se llama una sola vez por ping que **aparece** en la
   * bandeja (el adapter dedupea). La primera foto no avisa: los pendientes que
   * ya estaban no son noticia.
   */
  onNewPings?: (count: number) => void;
  /**
   * Eventos del contrato recién recibidos, con la identidad de la sesión.
   *
   * Es el único punto donde SSE y polling convergen, así que enganchar acá un
   * efecto (un sonido, una métrica) no puede duplicarse ni depender del
   * transporte. Quien escuche tiene que dedupear por `id`: un frame reenviado y
   * una página de polling repetida traen el mismo evento.
   */
  onEvents?: (events: readonly LiveEvent[], selfId: string | null) => void;
  /**
   * Log de diagnóstico con prefijo `[geo]`. La app pasa `console.info`; los tests
   * no, así el ruido queda en el navegador y no en la salida de vitest.
   */
  log?: (message: string) => void;
  /** Catálogo para la UI. `null` significa "volvé al dataset del build". */
  onCatalog?: (profiles: readonly UiProfile[] | null, source: DemoSource) => void;
  heartbeatMs?: number;
  pollMs?: number;
  reseedMs?: number;
  /**
   * Cada cuánto se relee el punto propio cuando la presencia es GPS.
   * Default: 10 s. Por debajo de ese intervalo el GPS sólo aporta ruido.
   */
  trackMs?: number;
  /** Cada cuánto se refresca la bandeja. El contrato no tiene push de pings. */
  pingsMs?: number;
  /** Silencio tolerado del stream antes de caer a polling. Default: 25 s. */
  streamStallMs?: number;
  /** Cada cuánto se pregunta al watchdog. Default: 5 s. */
  watchdogTickMs?: number;
  /**
   * Pista de red para runtimes sin `navigator.onLine` (nativo). El latido es el
   * único probe real: un `PUT /presence` que llega prueba que hay red; uno que
   * muere por red lo desmiente. En web el provider pasa `reportNetworkResult`,
   * que es no-op porque ahí manda el navegador.
   */
  onNetworkProbe?: (online: boolean) => void;
};

export type LiveController = {
  getSettings(): LiveSettings | null;
  getState(): LiveState;
  subscribe(listener: () => void): () => void;
  /** `false` si no se pudo abrir (sin zona, sin API): la UI se queda con el dataset. */
  start(): Promise<boolean>;
  /** `POST /auth/google`: abre una sesión de cuenta real y escribe la presencia. */
  loginWithGoogle(idToken: string): Promise<LoginResult>;
  /** Restaura una sesión persistida al recargar; no abre una sesión nueva. */
  resume(session: LiveState['session']): Promise<boolean>;
  /** `DELETE /me`: borra la cuenta y deja la UI sin sesión. */
  deleteAccount(): Promise<LiveActionResult>;
  /** `PATCH /me`: onboarding/edición. Actualiza `self` y baja la bandera. */
  updateMe(patch: ProfileUpdate): Promise<LiveActionResult>;
  /** `POST /me/photo`: sube la foto (base64) y refresca `self`. */
  uploadPhoto(data: string): Promise<LiveActionResult>;
  stop(): Promise<void>;
  refresh(): Promise<void>;
  /**
   * Refresh completo del modo live: presencia (sin tocar `visibility`),
   * discovery, matches, pings, notificaciones y catálogo. Es lo que dispara el
   * pull-to-refresh y el botón del header. Sin sesión no hace nada.
   */
  refreshAll(): Promise<void>;
  refreshRows(): Promise<void>;
  /** Vuelve a pedir las dos bandejas (`inbox` + `sent`). */
  refreshPings(): Promise<void>;
  /** `POST /pings`: devuelve el estado que quedó (`pending` o `accepted`). */
  sendPing(targetProfileId: string): Promise<PingResult>;
  /** `POST /pings/{id}/accept`: crea el match y refresca la bandeja. */
  acceptPing(pingId: string): Promise<PingResult>;
  /** `POST /pings/{id}/reject`: sin match, la fila queda `rejected`. */
  rejectPing(pingId: string): Promise<PingResult>;
  /**
   * Cambia la visibilidad propia. En `ghost` la sesión sigue online y viendo,
   * pero el humano desaparece del descubrimiento ajeno. Persiste la elección vía
   * `onVisibilityChange`; los latidos posteriores no la repiten.
   */
  setVisibility(visibility: Visibility): Promise<LiveActionResult>;
  /** `GET /blocks`: la lista propia, con el otro proyectado. */
  refreshBlocks(): Promise<void>;
  /** `POST /blocks`: idempotente. */
  block(profileId: string): Promise<BlockResult>;
  /** `DELETE /blocks/{profileId}`: idempotente en el resultado. */
  unblock(profileId: string): Promise<BlockResult>;
  /** `POST /reports`: registra la señal y devuelve el acuse. No bloquea. */
  report(profileId: string, reason: ReportReason): Promise<LiveActionResult>;
  /** `GET /notifications` + `unreadCount`. La llama el stream y la pantalla. */
  refreshNotifications(): Promise<void>;
  /** `POST /notifications/read`: todas si se omite `notificationIds`. */
  markNotificationsRead(notificationIds?: readonly string[]): Promise<MarkReadResult>;
  /** `GET /matches`: la bandeja de conversaciones. */
  refreshMatches(): Promise<void>;
  /**
   * Abre una conversación: primera página de mensajes y `POST /read` para apagar
   * el `unreadCount`. Deja el chat en `state.chat` (la pantalla lo dibuja).
   */
  openChat(matchId: string): Promise<OpenChatResult>;
  /** Vuelve al chat del dataset. No toca la bandeja. */
  closeChat(): void;
  /** Pide la página siguiente (mensajes **posteriores**) y la agrega al final. */
  loadMoreMessages(): Promise<void>;
  /** Relee la primera página y reconcilia sin mover al usuario. */
  refreshChat(): Promise<void>;
  /**
   * `POST /matches/{id}/messages`. Optimista con `clientMessageId` estable: la
   * misma clave en un reintento devuelve el mismo mensaje y no duplica burbujas.
   */
  sendChatMessage(
    matchId: string,
    body: string,
    clientMessageId?: string,
  ): Promise<SendMessageResult>;
  /**
   * `POST /demo/reset/self`: cierra la sesión propia, limpia lo privado propio y
   * deja la UI en el sheet de zona. No toca el reset global ni el catálogo.
   */
  resetSelf(): Promise<LiveActionResult>;
  setFilters(filters: DiscoveryFilters): void;
  /**
   * El gesto "Usar mi ubicación": un pedido y, si el punto es GPS, arranca el
   * seguimiento periódico (10 s, umbral de 10 m).
   */
  requestLocation(): Promise<void>;
  /** Elige la zona demo. Recrea la sesión si la zona es de otra región. */
  chooseZone(zoneKey: string): Promise<void>;
  /** Vuelve a mostrar el sheet de zona (después de un "Ahora no"). */
  openZoneSheet(): void;
  dismissZoneSheet(): void;
  claim(slot: number): Promise<LiveActionResult>;
  takeover(slot: number): Promise<LiveActionResult>;
  /**
   * Red del device (D7). `false` apaga latido, polling, bandejas y seguimiento
   * **y cierra el stream**, sin tocar `status`, `notice` ni `session`: la red no
   * es estado de sesión. Mientras está apagada, los fallos del latido y del
   * transporte no se cuentan, así que un offline de 20 s no puede terminar en
   * `degrade()` (que hace logout y deja `session: null`).
   *
   * **Límite conocido:** si la sesión ya degradó, volver online no la
   * reconecta (no hay sesión que reanudar). La UI queda con el chip de
   * reintento existente, que es el gesto explícito para abrir una nueva.
   */
  setNetworkOnline(online: boolean): void;
  /**
   * Reanuda la presencia después de la pausa offline o al volver a la pestaña:
   * rearma el latido, hace un `PUT /presence` inmediato (con su `refreshDiscovery`)
   * y reconstruye transporte y bandejas si faltan. Sin sesión o sin presencia es
   * no-op. Idempotente dentro del mismo gesto: dos avisos juntos (red y
   * visibilidad) no escriben la presencia dos veces.
   */
  resumePresence(): Promise<void>;
};

const DEFAULT_HEARTBEAT_MS = 8_000;
/** 10 s: el radar no necesita más resolución y cada lectura enciende el GPS. */
const DEFAULT_TRACK_MS = 10_000;
const DEFAULT_POLL_MS = 3_000;
const DEFAULT_RESEED_MS = 1_200;
/** 5 s: la bandeja no es un chat, pero el ping tiene que sentirse vivo. */
const DEFAULT_PINGS_MS = 5_000;
/** 5 s: revisar el watchdog es barato y el silencio se detecta dentro de 5 s. */
const DEFAULT_WATCHDOG_TICK_MS = 5_000;
/**
 * Ventana de coalescencia de `resumePresence()`.
 *
 * `online` y `visibilitychange` pueden llegar en el mismo gesto (volver a la
 * pestaña reconecta la red). Dos `PUT /presence` del mismo hecho son dos
 * escrituras y un hueco de TTL gratis; 1 s alcanza para unirlas sin atrasar la
 * reconexión siguiente.
 */
const RESUME_COALESCE_MS = 1_000;
/**
 * Tope de páginas que se leen de una conversación.
 *
 * El contrato pagina **hacia adelante** (`nextCursor` = "lo que sigue"), así que
 * para ver el final de un chat hay que recorrer desde el principio. 10 páginas
 * son 1.000 mensajes: un chat de la demo nunca llega ahí, y el que llegue sigue
 * teniendo "cargar mensajes nuevos" con el cursor que quedó.
 */
const MAX_CHAT_PAGES = 10;
/** Default de `DiscoveryQuery.radiusM` en el contrato. */
const DEFAULT_RADIUS_M = 5_000;

function isConnected(status: LiveState['status']): boolean {
  return status === 'live' || status === 'polling';
}

/**
 * Cuenta real: el backend le asigna `demoSlot: null` y `sourceType: 'human'`.
 *
 * Importa porque una cuenta **no tiene zona demo**: registrarla con
 * `demoZoneKey` la rechaza el server (`LOCATION_REQUIRED`) y dos fallos
 * seguidos degradan la sesión. Un invitado (o un perfil con slot) sí puede caer
 * a la zona demo como siempre.
 */
function isAccountSession(session: LiveState['session']): boolean {
  return session !== null && session.demoSlot === null && session.sourceType === 'human';
}

/** `GeoResult` sin `ok` → causa del sheet. Nunca se llama con `ok`. */
function failureCause(status: Exclude<GeoResult['status'], 'ok'>): ZonePromptCause {
  return status;
}

export function createLiveController(ports: LiveControllerPorts): LiveController {
  /**
   * `let`: la auto-reparación puede reemplazar la base viva por la del build sin
   * recrear el controlador (recrearlo perdería zona, filtros y suscripciones).
   */
  let settings = ports.settings;
  let api: LiveApi | null =
    settings === null ? null : createLiveApi({ baseUrl: settings.baseUrl, fetchImpl: ports.fetchImpl });
  /**
   * Una sola reparación por controlador. Sin este flag, un reintento fallido
   * volvería a reparar y armaría un loop contra una API que no está.
   */
  let healedApiOverride = false;

  let state: LiveState = emptyLiveState();
  const listeners = new Set<() => void>();
  /** Zona demo en uso. Es la que define la región de la sesión. */
  let zone: string | null = ports.initialZoneKey ?? null;
  /**
   * Elección de visibilidad que sobrevive a la sesión. El estado del server
   * (`state.visibility`) es la verdad vigente; esto es lo que se reaplica al
   * abrir una sesión nueva, porque el server arranca en `visible`.
   */
  let preferredVisibility: Visibility = ports.initialVisibility ?? 'visible';
  /** Lo que se repite en cada latido: el punto (si se pudo) o la zona demo. */
  let presence: PresenceTarget | null = null;
  let cursor: string | null = null;
  let filters: DiscoveryFilters | null = null;
  let queryKey = '';
  let failures = 0;
  /**
   * Red del device caída (D7). Vive **fuera** de `state`: la red no es estado de
   * sesión y no debe ensuciar el golden ni la UI. Mientras es `true`, el latido
   * y los errores de stream/poll no cuentan fallos: `degrade()` hace logout y
   * `session: null`, así que un offline de 20 s destruiría la sesión.
   */
  let networkOffline = false;
  /** Marca del último `resumePresence()`: evita dos `PUT` por el mismo gesto. */
  let lastResumeAt = 0;
  let polling = false;
  let source: EventSourceLike | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let reseedTimer: ReturnType<typeof setTimeout> | null = null;
  let pingsTimer: ReturnType<typeof setInterval> | null = null;
  let watchdogTimer: ReturnType<typeof setInterval> | null = null;
  /**
   * Lectura periódica del punto propio. Vive sólo con presencia GPS: es el reloj
   * que convierte "un punto al tocar el botón" en "un punto que sigue a la
   * persona".
   */
  let trackTimer: ReturnType<typeof setInterval> | null = null;
  /** Una lectura en vuelo por vez: el proveedor puede tardar más que el tick. */
  let trackBusy = false;
  /**
   * Generación del seguimiento. Se incrementa al apagarlo: una lectura que
   * vuelve tarde (cerraste sesión, cambiaste de zona) no puede escribir sobre el
   * estado nuevo. Sin esto, una lectura lenta del proveedor podía mandar el
   * punto de la sesión anterior a la siguiente.
   */
  let trackRun = 0;
  /**
   * Último punto **enviado** (no el último leído): es la referencia del umbral
   * de 10 m. Se limpia al soltar la presencia GPS.
   */
  let sentPoint: GeoPoint | null = null;

  const notify = (): void => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const set = (patch: Partial<LiveState>): void => {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof LiveState)[]) {
      if (patch[key] !== state[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) {
      return;
    }
    state = { ...state, ...patch };
    notify();
  };

  const emitCatalog = (): void => {
    ports.onCatalog?.(toUiProfiles(state.discovery), 'live');
  };

  const emitDataset = (): void => {
    ports.onCatalog?.(null, 'dataset');
  };

  const log = ports.log ?? ((): void => undefined);

  /**
   * Descarta el override guardado y reconstruye el cliente contra la base del
   * build. Devuelve `true` sólo si efectivamente reparó: el llamador usa eso para
   * reintentar **una vez**.
   *
   * El caso real: el override guardado (clave `nearbyig.api`) con un túnel
   * apagado gana sobre la base del build, el host no resuelve y la UI no tenía
   * salida. Borrar el override es parte de la reparación: si no, la próxima carga
   * vuelve a caer en el mismo host muerto.
   */
  const healApiOverride = (): boolean => {
    const buildBase = ports.buildApiBase ?? null;
    const decision = shouldHealApiOverride({
      origin: ports.apiBaseOrigin ?? null,
      currentBase: api?.baseUrl ?? null,
      buildBase,
      alreadyHealed: healedApiOverride,
    });
    if (!decision || buildBase === null) {
      return false;
    }
    healedApiOverride = true;
    ports.clearStoredApi?.();
    api = createLiveApi({ baseUrl: buildBase, fetchImpl: ports.fetchImpl });
    settings = { baseUrl: buildBase };
    log('[geo] api override descartado: reintento contra la base del build');
    return true;
  };

  /**
   * **Watchdog.** Un `onopen` con el stream mudo es el caso que rompía la demo a
   * través de Cloudflare: el cliente marcaba `sse`, dejaba de pollear y no llegaba
   * ni un frame. Acá se cuenta desde el armado (la creación del `EventSource`) y
   * cada frame reinicia la cuenta; `stallMs` de silencio degrada a polling, que es
   * el transporte que sí atraviesa el túnel.
   */
  const watchdog = createStreamWatchdog({
    stallMs: ports.streamStallMs ?? DEFAULT_STALL_MS,
    now: () => Date.now(),
    onStall: () => {
      log('[stream] watchdog=stale → polling');
      onStreamError();
    },
  });

  const stopWatchdog = (): void => {
    watchdog.disarm();
    if (watchdogTimer !== null) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
  };

  /** Un solo tick para todo el ciclo de vida del stream: armado y desarmado juntos. */
  const startWatchdog = (): void => {
    watchdog.arm();
    if (watchdogTimer !== null) {
      return;
    }
    watchdogTimer = setInterval(() => {
      watchdog.check();
    }, ports.watchdogTickMs ?? DEFAULT_WATCHDOG_TICK_MS);
  };

  /** Actualiza un subconjunto del diagnóstico sin pisar el resto. */
  const diagnose = (patch: Partial<LiveDiagnostics>): void => {
    set({ diagnostics: { ...state.diagnostics, ...patch } });
  };

  /** Fija la zona activa y la persiste: una recarga no vuelve a preguntar. */
  const applyZone = (zoneKey: string): void => {
    const changed = zone !== zoneKey;
    zone = zoneKey;
    set({ zoneKey });
    if (changed) {
      ports.onZoneChange?.(zoneKey);
    }
  };

  const queryFor = (current: DiscoveryFilters): DiscoveryQuery => {
    const intentions = current.intentions;
    return {
      radiusM: current.radiusM,
      // El contrato acepta una sola intención por pedido. Con varias tildadas se
      // pide sin ese filtro y `visibleProfiles` recorta en el cliente: el
      // vocabulario es el mismo, así que el resultado también.
      intention: intentions !== null && intentions.length === 1 ? intentions[0] : undefined,
      gender: current.gender ?? undefined,
      verified: current.verifiedOnly ? true : undefined,
      online: current.onlineOnly ? true : undefined,
    };
  };

  const query = (): DiscoveryQuery =>
    queryFor(
      filters ?? {
        intentions: null,
        gender: null,
        verifiedOnly: false,
        onlineOnly: false,
        radiusM: DEFAULT_RADIUS_M,
      },
    );

  const noticeFor = (error: unknown): LiveNotice => {
    if (error instanceof LiveApiError && error.status === 401) {
      return 'session-lost';
    }
    return 'unreachable';
  };

  /**
   * Registra la presencia del objetivo y devuelve de dónde salieron las
   * distancias.
   *
   * **Una cuenta real manda `{point}` desde cualquier lugar.** El punto fuera de
   * todo polígono no es un error del contrato: el server responde
   * `{zoneKey:null, fallbackRequired:false}`, guarda el punto y la presencia
   * queda en la región de la sesión. Para una cuenta `fallbackRequired` nunca
   * aplica; se queda en `gps`, sin `outside-zone` ni aviso.
   *
   * El fallback con `fallbackRequired:true` es sólo del flujo demo/invitado: se
   * re-registra con la zona demo de la región + un aviso, en vez de dejar la
   * presencia sin zona. Es la red del server ante un punto que el cliente no
   * proyectó antes de mandar (`zoneForPoint`).
   *
   * `presenceZoneKey` guarda la zona real que devolvió el server (la de la
   * presencia), distinta de `zoneKey`, la zona demo de la sesión.
   */
  const registerPresence = async (
    target: PresenceTarget,
    zoneKey: string | null,
    visibility?: Visibility,
  ): Promise<LiveLocation> => {
    if (api === null) {
      return 'demo';
    }
    const result = await api.presence(target, visibility);
    diagnose({
      presenceStatus: result.status,
      presenceZoneKey: result.zoneKey,
      fallbackRequired: result.fallbackRequired,
    });
    set({ visibility: result.visibility, presenceZoneKey: result.zoneKey });
    // Una cuenta puede mudarse de región con el GPS: el server movió perfil y
    // sesión. El cliente tiene que seguirla o `/me` y `/demo/profiles` quedan
    // apuntando a la región vieja.
    if (
      state.session !== null &&
      state.session.demoSlot === null &&
      state.session.sourceType === 'human' &&
      result.regionKey !== state.session.regionKey
    ) {
      const moved = { ...state.session, regionKey: result.regionKey };
      set({ session: moved });
      saveSession(moved);
    }
    log(
      `[geo] presence=${result.status} region=${result.regionKey} zone=${result.zoneKey ?? 'none'} visibility=${result.visibility} fallback=${result.fallbackRequired}`,
    );
    if ('point' in target && result.fallbackRequired && !isAccountSession(state.session)) {
      // Sólo demo/invitado cae a la zona demo. Una cuenta nunca entra acá: no
      // tiene zona demo y el server le responde `fallbackRequired:false` aunque
      // el punto esté fuera del catálogo.
      // Sin zona local no hay zona demo a la que caer: un invitado no puede
      // llegar acá sin zona, pero el guard deja el tipo honesto.
      if (zoneKey === null) {
        set({ notice: 'outside-zone', zonePrompt: 'outside-zone', point: null });
        return 'demo';
      }
      // La visibilidad vigente se conserva: el fallback sólo corrige la zona.
      const fallback = await api.presence({ demoZoneKey: zoneKey }, visibility);
      diagnose({
        presenceStatus: fallback.status,
        presenceZoneKey: fallback.zoneKey,
        fallbackRequired: fallback.fallbackRequired,
      });
      set({ visibility: fallback.visibility, presenceZoneKey: fallback.zoneKey });
      log(
        `[geo] presence=${fallback.status} region=${fallback.regionKey} zone=${fallback.zoneKey ?? 'none'} visibility=${fallback.visibility} fallback=${fallback.fallbackRequired}`,
      );
      presence = { demoZoneKey: zoneKey };
      set({ notice: 'outside-zone', zonePrompt: 'outside-zone', point: null });
      return 'demo';
    }
    presence = target;
    // Un punto que sí se pudo proyectar cierra el sheet y borra el aviso.
    set({ notice: null, zonePrompt: null });
    return 'point' in target ? 'gps' : 'demo';
  };

  /**
   * Apaga la lectura periódica del punto. Se llama al cerrar sesión, al degradar
   * y cada vez que la presencia deja de ser GPS: la zona demo no tiene nada que
   * seguir, y un timer huérfano seguiría pidiendo ubicación en segundo plano.
   */
  const stopTracking = (): void => {
    if (trackTimer !== null) {
      clearInterval(trackTimer);
      trackTimer = null;
    }
    // Una lectura en vuelo termina sola; su resultado se descarta al ver que la
    // generación cambió.
    trackRun += 1;
    trackBusy = false;
  };

  /**
   * Cae a la zona demo sin romper la sesión: es la salida cuando el permiso se
   * revoca, cuando el navegador deja de entregar la ubicación o cuando la
   * persona se fue de la zona del catálogo. `cause` es lo que explica el sheet;
   * nunca se manda `visibility`, así que el ghost se mantiene.
   *
   * **Una cuenta real no cae a la zona demo.** No tiene slot demo: registrarla
   * con `demoZoneKey` la rechaza el server (`LOCATION_REQUIRED`) y dos fallos
   * seguidos disparan `degrade()` (logout). Por eso la cuenta se queda sin
   * presencia, con el gate de ubicación apuntando a la causa real y la sesión
   * viva. El invitado conserva el fallback de siempre.
   */
  const fallBackToDemo = async (cause: ZonePromptCause): Promise<void> => {
    stopTracking();
    sentPoint = null;
    if (isAccountSession(state.session)) {
      // Sin presencia que latir: el próximo `beat()`/`refreshPresence()` sale
      // por el guard de `presence === null` en vez de mandar la zona demo.
      presence = null;
      set({ location: null, point: null, zonePrompt: cause, presenceZoneKey: null });
      log(`[geo] account lost location: ${cause} (no demo fallback)`);
      return;
    }
    const zoneKey = zone ?? state.zoneKey;
    if (api === null || state.session === null || zoneKey === null) {
      set({ location: 'demo', point: null, zonePrompt: cause });
      return;
    }
    try {
      await registerPresence({ demoZoneKey: zoneKey }, zoneKey);
    } catch (error) {
      failures += 1;
      if (failures >= 2) {
        degrade(error);
        return;
      }
    }
    // `registerPresence` limpia avisos al registrar; el motivo del cambio de
    // fuente de ubicación se dice después.
    const patch: Partial<LiveState> = { location: 'demo', point: null, zonePrompt: cause };
    if (cause === 'outside-zone') {
      patch.notice = 'outside-zone';
    }
    set(patch);
  };

  /**
   * Una vuelta del seguimiento.
   *
   * **No gasta requests de más.** Primero lee; si se movió menos de 10 m
   * respecto del último punto **enviado**, termina sin tocar la red. Un
   * `timeout`/`unavailable` se reintenta en la vuelta siguiente (una lectura
   * perdida no es una revocación); `denied`/`unsupported`/`insecure` llevan al
   * gate de ubicación (cuenta) o a la zona demo (invitado). El corte local por
   * `outside-zone` queda sólo para demo/invitado: una cuenta manda el punto
   * igual y el server decide su zona y región.
   */
  const trackOnce = async (): Promise<void> => {
    if (api === null || ports.requestPoint === undefined || trackBusy) {
      return;
    }
    if (state.location !== 'gps' || state.session === null) {
      stopTracking();
      return;
    }
    trackBusy = true;
    const run = trackRun;
    try {
      const geo = await ports.requestPoint(TRACK_OPTIONS);
      // La presencia pudo cambiar mientras el proveedor respondía.
      if (run !== trackRun || state.location !== 'gps' || state.session === null) {
        return;
      }
      if (geo.status === 'denied' || geo.status === 'unsupported' || geo.status === 'insecure') {
        log(`[geo] track=${geo.status} → zona demo`);
        diagnose({ geo: geo.status, accuracyM: null });
        await fallBackToDemo(geo.status);
        return;
      }
      if (geo.status !== 'ok') {
        log(`[geo] track=${geo.status}`);
        return;
      }
      diagnose({ geo: 'ok', accuracyM: geo.accuracyM });
      if (!movedEnough(geo.point, sentPoint)) {
        return;
      }
      const account = isAccountSession(state.session);
      const zoneKey = account ? null : zoneForPoint(geo.point);
      if (!account && (zoneKey === null || regionForZone(zoneKey) !== state.session.regionKey)) {
        // Salirse de la zona (o de la región de la sesión) es sólo un problema
        // de demo/invitado: no se arregla con un PUT de punto y se vuelve a la
        // zona demo. Una cuenta manda su punto en cualquier lugar; el server
        // decide zona y región (y `registerPresence` sigue la mudanza).
        log('[geo] track=outside-zone');
        await fallBackToDemo('outside-zone');
        return;
      }
      const location = await registerPresence({ point: geo.point }, zoneKey);
      if (location !== 'gps') {
        // El server pidió fallback: `registerPresence` ya dejó la zona demo.
        stopTracking();
        return;
      }
      set({ location, point: geo.point });
      sentPoint = geo.point;
      // El `PUT` del seguimiento ya renovó la presencia: el próximo latido se
      // corre un intervalo completo para no repetir el mismo hecho (y la TTL de
      // 12 s sigue cubierta por los 8 s del latido).
      armHeartbeat();
      await refreshDiscovery();
    } catch (error) {
      failures += 1;
      if (failures >= 2) {
        degrade(error);
      }
    } finally {
      trackBusy = false;
    }
  };

  /** Arranca la lectura periódica si corresponde. Idempotente. */
  const startTracking = (): void => {
    if (trackTimer !== null || api === null || ports.requestPoint === undefined) {
      return;
    }
    if (state.location !== 'gps' || state.session === null) {
      return;
    }
    trackTimer = setInterval(() => {
      void trackOnce();
    }, ports.trackMs ?? DEFAULT_TRACK_MS);
  };

  /**
   * Punto único que sincroniza el seguimiento con la presencia registrada: GPS
   * lo arranca, zona demo lo apaga. Se llama después de cada
   * `set({ location, point })` que salga de un `registerPresence`, así no hay
   * dos lugares que decidan si se sigue o no.
   */
  const syncTracking = (): void => {
    if (state.location === 'gps' && state.point !== null) {
      sentPoint = state.point;
      startTracking();
      return;
    }
    sentPoint = null;
    stopTracking();
  };

  const clearTimers = (): void => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (reseedTimer !== null) {
      clearTimeout(reseedTimer);
      reseedTimer = null;
    }
    if (pingsTimer !== null) {
      clearInterval(pingsTimer);
      pingsTimer = null;
    }
    stopTracking();
    sentPoint = null;
    stopWatchdog();
  };

  const closeStream = (): void => {
    if (source !== null) {
      source.onopen = null;
      source.onerror = null;
      source.close();
      source = null;
    }
  };

  const stopPolling = (): void => {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  /** Vuelta al dataset por pérdida de sesión o de red: nunca deja la UI colgada. */
  const degrade = (error: unknown): void => {
    const notice = noticeFor(error);
    const code = error instanceof LiveApiError ? error.code : null;
    clearTimers();
    stopPolling();
    closeStream();
    // Sin sesión no hay latido que pausar: el flag no puede quedar trabado para
    // el próximo `start()`.
    networkOffline = false;
    cursor = null;
    failures = 0;
    presence = null;
    set({
      status: 'offline',
      transport: 'none',
      notice,
      error: code,
      location: null,
      point: null,
      presenceZoneKey: null,
      pings: [],
      sentPings: [],
      pingsAt: null,
      pingError: null,
      self: null,
      selfSource: null,
      visibility: 'visible',
      blocks: [],
      blocksAt: null,
      blockError: null,
      reported: [],
      reportError: null,
      notifications: [],
      unreadCount: 0,
      notificationsAt: null,
      notificationError: null,
      matches: [],
      matchesAt: null,
      matchError: null,
      chat: null,
    });
    emitDataset();
    if (api !== null && state.session !== null) {
      // Best effort: la sesión ya puede estar revocada.
      void api.logout().catch(() => undefined);
    }
    set({ session: null });
  };

  /**
   * Cierra la sesión actual sin tocar la zona elegida: es el paso previo a
   * abrir otra en la región correcta. `silent` evita el parpadeo al dataset en
   * medio de un cambio de zona (la nueva sesión llega en el mismo gesto).
   */
  const closeSession = async (silent: boolean): Promise<void> => {
    const hadSession = state.session !== null;
    clearTimers();
    stopPolling();
    closeStream();
    // La próxima sesión arranca con vida propia: si la pausa offline quedó
    // puesta, el latido nuevo no puede nacer salteado.
    networkOffline = false;
    cursor = null;
    failures = 0;
    presence = null;
    set({
      session: null,
      discovery: [],
      rows: [],
      pings: [],
      sentPings: [],
      pingsAt: null,
      pingError: null,
      self: null,
      selfSource: null,
      visibility: 'visible',
      blocks: [],
      blocksAt: null,
      blockError: null,
      reported: [],
      reportError: null,
      notifications: [],
      unreadCount: 0,
      notificationsAt: null,
      notificationError: null,
      matches: [],
      matchesAt: null,
      matchError: null,
      chat: null,
      lastSeq: 0,
      lastEventAt: null,
      location: null,
      transport: 'none',
      status: 'idle',
      point: null,
      presenceZoneKey: null,
    });
    if (silent) {
      return;
    }
    emitDataset();
    if (api !== null && hadSession) {
      await api.logout().catch(() => undefined);
    }
  };

  const apply = (events: readonly LiveEvent[]): void => {
    // La identidad la conoce el controlador: el que escucha no tiene que
    // buscarla en el estado para distinguir un mensaje propio de uno ajeno.
    ports.onEvents?.(events, state.session?.profileId ?? null);
    const result = applyEvents(state.discovery, events, state.lastSeq);
    const patch: Partial<LiveState> = { lastSeq: result.lastSeq, lastEventAt: Date.now() };
    if (result.changed) {
      patch.discovery = result.rows;
    }
    set(patch);
    if (result.changed) {
      emitCatalog();
    }
    if (result.unknownProfile) {
      scheduleReseed();
    }
    // Un ping o un match del stream no esperan al próximo tick de la bandeja: se
    // piden en el acto. El dedupe por peer evita que esto duplique el toast. La
    // campana se refresca con los mismos eventos: no tiene polling propio para
    // no sumar requests al rate limit del backend.
    if (events.some((event) => event.type === 'ping.received' || event.type === 'match.created')) {
      void refreshPings();
    }
    // Un match nuevo cambia la bandeja de conversaciones sin que el usuario haga
    // nada: se pide en el acto. La bandeja no tiene polling propio (mismo motivo
    // que la campana: no sumar requests al rate limit).
    if (events.some((event) => event.type === 'match.created')) {
      void refreshMatches();
    }
    // Un mensaje nuevo del otro lado se ve solo si la
    // conversación está abierta. Se relee la página y se reconcilia por
    // `clientMessageId`, así no se duplica lo que el usuario acaba de mandar. La
    // bandeja se refresca siempre: el preview y el `unreadCount` cambian igual.
    if (events.some((event) => event.type === 'message.created')) {
      void refreshMatches();
      const openChatId = state.chat === null ? null : state.chat.matchId;
      if (
        openChatId !== null &&
        events.some(
          (event) =>
            event.type === 'message.created' && event.payload['matchId'] === openChatId,
        )
      ) {
        void refreshChat();
      }
    }
    if (
      events.some(
        (event) =>
          event.type === 'ping.received' ||
          event.type === 'match.created' ||
          event.type === 'message.created',
      )
    ) {
      void refreshNotifications();
    }
  };

  const refreshDiscovery = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    const rows = await api.discovery(query());
    set({ discovery: rows, error: null });
    emitCatalog();
  };

  /**
   * Re-registra la presencia vigente **sin tocar `visibility`**: renueva la TTL
   * y la zona en el mismo gesto que la foto, y conserva el último punto enviado
   * (nunca uno nuevo: leer el GPS es del seguimiento, no del refresh manual).
   */
  const refreshPresence = async (): Promise<void> => {
    if (api === null || presence === null || state.session === null) {
      return;
    }
    const accountPoint = 'point' in presence && isAccountSession(state.session);
    const zoneKey = accountPoint
      ? null
      : 'demoZoneKey' in presence
        ? presence.demoZoneKey
        : (zoneForPoint(presence.point) ?? zone);
    if (!accountPoint && zoneKey === null) {
      return;
    }
    const location = await registerPresence(presence, zoneKey);
    set({ location, point: location === 'gps' && 'point' in presence ? presence.point : null });
    syncTracking();
  };

  /**
   * Refresh completo: presencia, discovery, matches, pings, notificaciones y
   * catálogo. Es lo que disparan el gesto de tirar hacia abajo y el botón del
   * header; la presencia va primero porque discovery depende de ella.
   */
  const refreshAll = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      await refreshPresence();
    } catch (error) {
      failures += 1;
      if (failures >= 2) {
        degrade(error);
        return;
      }
    }
    await Promise.allSettled([
      refreshPings(),
      refreshMatches(),
      refreshNotifications(),
      refreshRows(),
    ]);
    await refreshDiscovery().catch((error: unknown) => {
      failures += 1;
      if (failures >= 2) {
        degrade(error);
      }
    });
  };

  const scheduleReseed = (): void => {
    if (reseedTimer !== null) {
      return;
    }
    reseedTimer = setTimeout(() => {
      reseedTimer = null;
      void refreshDiscovery().catch((error: unknown) => {
        failures += 1;
        if (failures >= 2) {
          degrade(error);
        }
      });
    }, ports.reseedMs ?? DEFAULT_RESEED_MS);
  };

  const pollOnce = async (): Promise<void> => {
    if (api === null || polling || state.session === null) {
      return;
    }
    // Nunca dos transportes activos: si el SSE está entregando, no se pollea.
    if (state.transport === 'sse') {
      return;
    }
    polling = true;
    try {
      let page = await api.poll(cursor);
      let guard = 0;
      for (;;) {
        if (page.events.length > 0) {
          apply(page.events);
        }
        cursor = page.nextCursor ?? cursor;
        guard += 1;
        if (!page.hasMore || guard >= 5) {
          break;
        }
        page = await api.poll(cursor);
      }
      failures = 0;
      // Un poll exitoso limpia el aviso de degradación: el estado sigue vivo.
      if (state.notice === 'degraded') {
        set({ notice: null });
      }
    } catch (error) {
      // D7: un poll que muere mientras el device está sin conexión no prueba
      // que la sesión murió. La pausa ya apagó el timer; esto cubre el request
      // que quedó en vuelo.
      if (networkOffline) {
        return;
      }
      failures += 1;
      if (failures >= 2) {
        degrade(error);
      }
    } finally {
      polling = false;
    }
  };

  const startPolling = (): void => {
    if (state.status === 'offline' || state.status === 'idle') {
      return;
    }
    const wasLive = state.status === 'live';
    set({
      transport: 'polling',
      status: 'polling',
      notice: wasLive ? 'degraded' : state.notice,
    });
    if (pollTimer !== null) {
      return;
    }
    pollTimer = setInterval(() => {
      void pollOnce();
    }, ports.pollMs ?? DEFAULT_POLL_MS);
    void pollOnce();
  };

  /**
   * El stream se cayó. **Con el device sin conexión el error no es del
   * transporte**: no se abre polling (fallaría igual y sumaría fallos hacia un
   * `degrade` que cierra la sesión). La reconexión la pide `resumePresence()`
   * cuando la red vuelve.
   */
  const onStreamError = (): void => {
    stopWatchdog();
    closeStream();
    if (networkOffline) {
      return;
    }
    startPolling();
  };

  const connectStream = async (): Promise<void> => {
    if (api === null) {
      return;
    }
    const factory = ports.createEventSource;
    if (factory === undefined) {
      startPolling();
      return;
    }
    let ticket = '';
    try {
      ticket = await api.streamTicket();
    } catch {
      startPolling();
      return;
    }
    if (ticket === '') {
      startPolling();
      return;
    }
    // El watchdog se arma **antes** de crear el `EventSource`: el caso que
    // importa es justamente el que nunca dispara `onopen` (proxy con buffering).
    startWatchdog();
    const next = factory(api.streamUrl(ticket));
    if (next === null) {
      stopWatchdog();
      startPolling();
      return;
    }
    source = next;
    next.onopen = () => {
      // Un `onopen` es señal de vida: reinicia la cuenta del watchdog, pero no lo
      // apaga. Si después no llega ni un frame, igual se degrada a polling.
      watchdog.touch();
      stopPolling();
      set({ transport: 'sse', status: 'live', notice: null });
    };
    for (const type of EVENT_TYPES) {
      next.addEventListener(type, (event) => {
        // Un stream ya reemplazado o cerrado no puede aportar frames: si el
        // watchdog ya degradó, este listener es el fantasma del transporte viejo.
        if (source !== next) {
          return;
        }
        // Cualquier frame de los seis tipos es señal de vida del transporte.
        watchdog.touch();
        const parsed = parseEvent(event?.data);
        if (parsed !== null) {
          apply([parsed]);
        }
      });
    }
    next.onerror = onStreamError;
  };

  /**
   * Latido de presencia: mantiene viva la presencia (TTL 12 s) y repara la foto.
   *
   * **Una sola fuente de verdad para el punto.** El latido no decide el punto:
   * reenvía el `presence` vigente, que sólo el gesto y el seguimiento escriben.
   * Cuando el seguimiento manda un punto nuevo, reinicia la fase de este latido
   * (`armHeartbeat`) en vez de dejarlo caer encima: no hay dos escrituras del
   * mismo hecho ni un hueco de TTL.
   */
  const beat = async (): Promise<void> => {
    if (api === null || presence === null || state.session === null) {
      return;
    }
    // D7: sin red el latido no es evidencia de que la sesión murió. Se saltea
    // sin contar: el timer ya está apagado por la pausa, pero un `beat()` en
    // vuelo o uno pedido por `resumePresence()` puede llegar acá.
    if (networkOffline) {
      return;
    }
    try {
      await api.presence(presence);
      // Un `PUT` que llega es la prueba de red que tiene el nativo (D3).
      ports.onNetworkProbe?.(true);
      await refreshDiscovery();
      failures = 0;
    } catch (error) {
      // La pista sólo desmiente la red cuando el fallo es de red: un 500/401
      // con red arriba no es "sin conexión".
      ports.onNetworkProbe?.(isNetworkFailure(error) ? false : true);
      // La red se fue entre el pedido y la respuesta: no es un fallo de sesión.
      if (networkOffline) {
        return;
      }
      failures += 1;
      if (failures >= 2) {
        degrade(error);
      }
    }
  };

  /** Arma (o rearma) el latido con un intervalo completo por delante. */
  const armHeartbeat = (): void => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
    }
    heartbeatTimer = setInterval(() => {
      void beat();
    }, ports.heartbeatMs ?? DEFAULT_HEARTBEAT_MS);
  };

  const startHeartbeat = (): void => {
    if (heartbeatTimer !== null) {
      return;
    }
    armHeartbeat();
  };

  /**
   * **Pausa por red (D7).** Apaga todo lo que toca la red y cierra el stream.
   *
   * El orden importa: primero se cierran transporte y timers —`closeStream()`
   * desengancha `onerror` antes de cerrar, así el cierre no puede disparar un
   * fallo— y recién después se levanta el flag. Todo el bloque es sincrónico, así
   * que no hay `await` donde un request en vuelo pueda colarse: cuando su
   * `catch` corre, `networkOffline` ya está en `true` y el guard lo descarta.
   *
   * **No toca `status`/`session`/`notice`.** La pausa no es una degradación: al
   * volver, la misma sesión sigue viva y `resumePresence()` la re-registra.
   */
  const pausePresence = (): void => {
    clearTimers();
    stopPolling();
    closeStream();
    networkOffline = true;
    // Los fallos previos a la pausa no se emparejan con los de después: sin
    // esto, un `unreachable` y una caída de red sumarían el `>= 2` de `degrade`.
    failures = 0;
  };

  /**
   * **Reanudación (D8).** Re-registra la presencia en el acto y reconstruye lo
   * que la pausa apagó.
   *
   * **Un solo `PUT`.** No usa `refreshAll()`: ése no rearma la fase del latido y
   * deja dos escrituras seguidas del mismo hecho. Acá se rearma primero
   * (`armHeartbeat`) y el `beat()` inmediato hereda el turno, así el próximo
   * `PUT` cae recién dentro de un intervalo completo. `beat()` ya trae su
   * `refreshDiscovery()`.
   *
   * **Idempotente.** `connectStream()`/`startPingPoll()` se saltean si ya hay
   * transporte y timer; la ventana de coalescencia evita que `online` y
   * `visibilitychange` del mismo gesto escriban la presencia dos veces.
   */
  const resumePresence = async (): Promise<void> => {
    if (api === null || state.session === null || presence === null) {
      return;
    }
    // El flag se limpia antes de cualquier salida: la red volvió aunque el
    // `PUT` falle después, y los fallos de ese `PUT` ya son contables.
    networkOffline = false;
    const now = Date.now();
    const coalesced = now - lastResumeAt < RESUME_COALESCE_MS;
    lastResumeAt = now;
    armHeartbeat();
    if (!coalesced) {
      await beat();
    }
    // Si el latido encontró la red caída otra vez, no se abre un transporte que
    // va a fallar: la próxima reconexión lo reintenta.
    if (networkOffline || api === null || state.session === null) {
      return;
    }
    if (source === null && pollTimer === null) {
      await connectStream();
    }
    startPingPoll();
  };

  const refreshRows = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      const rows = await api.listProfiles(state.session.regionKey);
      set({ rows });
    } catch {
      // La lista del selector es accesoria: su falla no tumba la sesión.
    }
  };

  /**
   * Foto de las dos bandejas. Es laxo a propósito: la bandeja es accesoria, y un
   * 500 en `/pings` no puede tumbar una sesión que está sirviendo descubrimiento.
   *
   * **Toast sin duplicados.** Sólo avisa si ya había una foto anterior (`pingsAt`)
   * y el ping es nuevo (`newPendingPeers` compara por peer). Un refresh que
   * repite exactamente los mismos pendientes no vuelve a avisar, y la primera
   * carga no convierte pendientes viejos en noticias.
   */
  const refreshPings = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      const [inbox, sent] = await Promise.all([api.listPings('inbox'), api.listPings('sent')]);
      const hadPhoto = state.pingsAt !== null;
      const previous = toPingRows(state.pings, 'inbox');
      set({ pings: inbox, sentPings: sent, pingsAt: Date.now() });
      if (hadPhoto) {
        const fresh = newPendingPeers(previous, toPingRows(inbox, 'inbox'));
        if (fresh.length > 0) {
          ports.onNewPings?.(fresh.length);
        }
      }
    } catch (error) {
      // Un 401 acá no significa que la sesión murió: el latido lo decide.
      log(
        `[ping] bandeja sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`,
      );
    }
  };

  const startPingPoll = (): void => {
    if (pingsTimer !== null) {
      return;
    }
    pingsTimer = setInterval(() => {
      void refreshPings();
    }, ports.pingsMs ?? DEFAULT_PINGS_MS);
    void refreshPings();
  };

  const safeCode = (error: unknown): string =>
    error instanceof LiveApiError ? error.code : 'NETWORK';

  /**
   * **Bandeja de matches.** Accesoria como la de pings: un 500 en `/matches` no
   * puede tumbar una sesión que está sirviendo descubrimiento. Se refresca en el
   * arranque, ante `match.created`/`message.created` del stream y cuando la
   * pantalla la pide.
   */
  const refreshMatches = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      const matches = await api.listMatches();
      set({ matches, matchesAt: Date.now(), matchError: null });
    } catch (error) {
      log(
        `[chat] matches sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`,
      );
    }
  };

  /**
   * Lee la conversación desde el principio hasta el final (o hasta
   * `MAX_CHAT_PAGES`), en orden y sin repetir.
   *
   * **Por qué recorre.** `MessagePage` pagina hacia adelante: la primera página
   * es la **más vieja**. Quedarse con ella dejaría al usuario leyendo el principio
   * de la conversación y sin ver el mensaje que acaba de llegar. El `merge` por
   * `id` hace que releer sea inofensivo, así que el mismo camino sirve para abrir
   * y para refrescar.
   */
  const readConversation = async (
    matchId: string,
    local: readonly LiveChatMessage[],
    selfId: string,
  ): Promise<{
    messages: LiveChatMessage[];
    nextCursor: string | null;
    hasMore: boolean;
    code: string | null;
  }> => {
    if (api === null) {
      return { messages: [...local], nextCursor: null, hasMore: false, code: 'NO_SESSION' };
    }
    let messages = [...local];
    let cursor: string | null = null;
    let nextCursor: string | null = null;
    let hasMore = false;
    let pages = 0;
    try {
      for (;;) {
        const page = await api.listMessages(matchId, cursor);
        messages = mergeChatMessages(page.messages, messages, selfId);
        nextCursor = page.nextCursor;
        hasMore = page.hasMore;
        pages += 1;
        if (!page.hasMore || page.nextCursor === null || pages >= MAX_CHAT_PAGES) {
          break;
        }
        cursor = page.nextCursor;
      }
      return { messages, nextCursor, hasMore, code: null };
    } catch (error) {
      return { messages, nextCursor, hasMore, code: safeCode(error) };
    }
  };

  /**
   * Abre una conversación.
   *
   * El orden importa: primero la foto de la bandeja (si el match no está, se pide
   * antes de abrir para no dibujar un chat sin nombre), después la primera página
   * de mensajes y al final `POST /read`, que es lo que apaga el `unreadCount` de
   * la fila. Marcar leído no bloquea la lectura: si falla, se avisa y se sigue.
   */
  const openChat = async (matchId: string): Promise<OpenChatResult> => {
    if (api === null || state.session === null) {
      return { ok: false, code: 'NO_SESSION' };
    }
    if (!state.matches.some((item) => item.match.id === matchId)) {
      await refreshMatches();
    }
    const found = state.matches.find((item) => item.match.id === matchId) ?? null;
    set({ chat: emptyChat(matchId, found === null ? null : found.peer), matchError: null });
    const page = await readConversation(matchId, [], state.session.profileId);
    const current = state.chat;
    if (current === null || current.matchId !== matchId) {
      return { ok: false, code: 'CHAT_CHANGED' };
    }
    set({
      chat: {
        ...current,
        messages: page.messages,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
        loading: false,
        error: page.code,
      },
    });
    if (page.code !== null) {
      return { ok: false, code: page.code };
    }
    try {
      await api.markMatchRead(matchId);
      // El server es la autoridad del `unreadCount`: se relee la bandeja.
      await refreshMatches();
    } catch (error) {
      log(
        `[chat] read sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`,
      );
    }
    return { ok: true, code: null };
  };

  const closeChat = (): void => {
    if (state.chat === null) {
      return;
    }
    set({ chat: null, matchError: null });
  };

  /**
   * Relee la conversación y reconcilia. Cuando llega `message.created` (por SSE
   * o por polling) el mensaje del otro lado aparece solo, sin que el usuario
   * toque nada y sin perder el scroll ni duplicar lo que ya mandó.
   */
  const refreshChat = async (): Promise<void> => {
    const chat = state.chat;
    if (api === null || state.session === null || chat === null) {
      return;
    }
    const page = await readConversation(chat.matchId, chat.messages, state.session.profileId);
    const current = state.chat;
    if (current === null || current.matchId !== chat.matchId) {
      return;
    }
    if (page.code !== null) {
      log(`[chat] mensajes sin respuesta code=${page.code}`);
      return;
    }
    set({
      chat: {
        ...current,
        messages: page.messages,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore,
      },
    });
  };

  /**
   * Página siguiente. El contrato pagina hacia adelante (`nextCursor` = "lo que
   * sigue"), así que la página se **agrega al final**: son los mensajes más
   * nuevos, no los más viejos.
   */
  const loadMoreMessages = async (): Promise<void> => {
    const chat = state.chat;
    if (api === null || state.session === null || chat === null || chat.loadingMore) {
      return;
    }
    if (chat.nextCursor === null || !chat.hasMore) {
      return;
    }
    set({ chat: { ...chat, loadingMore: true, error: null } });
    try {
      const page = await api.listMessages(chat.matchId, chat.nextCursor);
      const current = state.chat;
      if (current === null || current.matchId !== chat.matchId) {
        return;
      }
      set({
        chat: {
          ...current,
          messages: mergeChatMessages(page.messages, current.messages, state.session.profileId),
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
          loadingMore: false,
        },
      });
    } catch (error) {
      const code = safeCode(error);
      const current = state.chat;
      if (current !== null && current.matchId === chat.matchId) {
        set({ chat: { ...current, loadingMore: false, error: code } });
      }
    }
  };

  /**
   * Envía un mensaje.
   *
   * **Optimista y reconciliado.** La burbuja entra en el acto con un
   * `clientMessageId` estable (uuid), queda `sending` y se reemplaza por el
   * `Message` del server cuando vuelve —mismo `clientMessageId`, misma `key`—.
   * Un reintento reusa la clave: el contrato garantiza que el server devuelve el
   * mismo mensaje y no crea otro, así que reintentar no puede duplicar.
   *
   * **El texto no se toca.** Se recorta sólo para decidir si es válido; lo que se
   * manda es lo que el usuario escribió y el server recorta los bordes.
   */
  const sendChatMessage = async (
    matchId: string,
    body: string,
    clientMessageId?: string,
  ): Promise<SendMessageResult> => {
    if (api === null || state.session === null || state.chat === null) {
      return { ok: false, code: 'NO_SESSION' };
    }
    if (body.trim() === '') {
      return { ok: false, code: 'VALIDATION_FAILED' };
    }
    const selfId = state.session.profileId;
    const key = clientMessageId ?? newClientMessageId();
    const chat = state.chat;
    const known = chat.messages.some((message) => message.clientMessageId === key);
    const messages = known
      ? setMessageStatus(chat.messages, key, 'sending')
      : [
          ...chat.messages,
          optimisticMessage({
            clientMessageId: key,
            senderProfileId: selfId,
            body,
            createdAt: new Date().toISOString(),
          }),
        ];
    set({ chat: { ...chat, messages, error: null }, matchError: null });
    try {
      const message = await api.sendMessage(matchId, key, body);
      const current = state.chat;
      if (current !== null && current.matchId === matchId) {
        set({
          chat: {
            ...current,
            messages: mergeChatMessages([message], current.messages, selfId),
            error: null,
          },
        });
      }
      // El preview y el orden de la bandeja cambian con cada mensaje.
      void refreshMatches();
      return { ok: true, code: null };
    } catch (error) {
      const code = safeCode(error);
      const current = state.chat;
      if (current !== null && current.matchId === matchId) {
        set({
          chat: {
            ...current,
            messages: setMessageStatus(current.messages, key, 'failed'),
            error: code,
          },
        });
      }
      set({ matchError: code });
      return { ok: false, code };
    }
  };

  /**
   * Foto de los bloqueos propios. Accesoria como la bandeja: un 500 acá no puede
   * tumbar una sesión que está sirviendo descubrimiento.
   */
  const refreshBlocks = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      const blocks = await api.listBlocks();
      set({ blocks, blocksAt: Date.now(), blockError: null });
    } catch (error) {
      log(`[block] lista sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`);
    }
  };

  const block = async (profileId: string): Promise<BlockResult> => {
    if (api === null || state.session === null) {
      return { ok: false, code: 'NO_SESSION', profileId: null };
    }
    try {
      const created = await api.createBlock(profileId);
      set({ blockError: null });
      // El bloqueo cambia discovery, la bandeja y la lista: se refrescan juntos.
      await Promise.all([refreshBlocks(), refreshDiscovery(), refreshPings()]);
      return { ...ACTION_OK, profileId: created.profileId };
    } catch (error) {
      const code = safeCode(error);
      set({ blockError: code });
      return { ok: false, code, profileId: null };
    }
  };

  const unblock = async (profileId: string): Promise<BlockResult> => {
    if (api === null || state.session === null) {
      return { ok: false, code: 'NO_SESSION', profileId: null };
    }
    try {
      await api.deleteBlock(profileId);
      set({ blockError: null });
      await Promise.all([refreshBlocks(), refreshDiscovery()]);
      return { ...ACTION_OK, profileId };
    } catch (error) {
      const code = safeCode(error);
      set({ blockError: code });
      return { ok: false, code, profileId: null };
    }
  };

  /**
   * Reporte: registra la señal y nada más. No bloquea, no cambia discovery y no
   * devuelve identidad del reportado. Se recuerda el `profileId` pedido para que
   * la hoja muestre el acuse y no deje repetir el envío en esta sesión.
   */
  const report = async (
    profileId: string,
    reason: ReportReason,
  ): Promise<LiveActionResult> => {
    if (api === null || state.session === null) {
      return { ok: false, code: 'NO_SESSION' };
    }
    try {
      await api.createReport(profileId, reason);
      const reported = state.reported.includes(profileId)
        ? state.reported
        : [...state.reported, profileId];
      set({ reported, reportError: null });
      return ACTION_OK;
    } catch (error) {
      const code = safeCode(error);
      set({ reportError: code });
      return { ok: false, code };
    }
  };

  /**
   * Campana real. Sin polling propio: se refresca en el arranque, ante los
   * eventos del stream y cuando la pantalla lo pide. Tres requests cada 5 s
   * pasarían el rate limit del backend.
   */
  const refreshNotifications = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    try {
      const { notifications, unreadCount } = await api.listNotifications();
      set({
        notifications,
        unreadCount,
        notificationsAt: Date.now(),
        notificationError: null,
      });
    } catch (error) {
      log(
        `[notif] campana sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`,
      );
    }
  };

  const markNotificationsRead = async (
    notificationIds?: readonly string[],
  ): Promise<MarkReadResult> => {
    if (api === null || state.session === null) {
      return { ok: false, code: 'NO_SESSION', marked: 0 };
    }
    try {
      const result = await api.readNotifications(notificationIds);
      set({ unreadCount: result.unreadCount, notificationError: null });
      await refreshNotifications();
      return { ok: true, code: null, marked: result.marked };
    } catch (error) {
      const code = safeCode(error);
      set({ notificationError: code });
      await refreshNotifications();
      return { ok: false, code, marked: 0 };
    }
  };

  /**
   * **El latido no manda `visibility` a propósito.** Omitir el campo conserva
   * la vigente, así que estar en ghost sobrevive a cada `PUT /presence` de
   * posición. Sólo un cambio explícito del usuario la toca.
   */
  const setVisibility = async (next: Visibility): Promise<LiveActionResult> => {
    if (api === null || state.session === null || presence === null) {
      return { ok: false, code: 'NO_SESSION' };
    }
    try {
      const result = await api.presence(presence, next);
      preferredVisibility = result.visibility;
      set({ visibility: result.visibility, error: null });
      ports.onVisibilityChange?.(result.visibility);
      return ACTION_OK;
    } catch (error) {
      return { ok: false, code: safeCode(error) };
    }
  };

  /**
   * Perfil propio de la sesión: `GET /me` y, si esa operation todavía no existe
   * (404), la fila del catálogo con el mismo `profileId`. El fallback es
   * explícito (`selfSource: 'catalog'`) para que la UI pueda aclarar de dónde
   * salió el perfil en vez de mostrar el `self` del dataset como si fuera real.
   */
  const loadSelf = async (): Promise<void> => {
    if (api === null || state.session === null) {
      return;
    }
    const profileId = state.session.profileId;
    try {
      const me = await api.me();
      if (me !== null) {
        set({ self: me, selfSource: 'me' });
        return;
      }
    } catch (error) {
      log(`[ping] me sin respuesta status=${error instanceof LiveApiError ? error.status : 'network'}`);
    }
    const row =
      state.rows.find((candidate) => candidate.profileId === profileId) ??
      state.discovery.find((candidate) => candidate.profileId === profileId);
    set({ self: row ?? null, selfSource: row === undefined ? null : 'catalog' });
  };

  const pingFailure = (error: unknown): PingResult => {
    const code = error instanceof LiveApiError ? error.code : 'NETWORK';
    set({ pingError: code });
    return { ok: false, code, status: null, matchId: null };
  };

  const afterSlotChange = async (session: LiveState['session']): Promise<void> => {
    if (api !== null) {
      api.setToken(session?.token ?? null);
    }
    cursor = null;
    stopPolling();
    closeStream();
    set({
      session,
      transport: 'none',
      self: null,
      selfSource: null,
      pings: [],
      sentPings: [],
      pingsAt: null,
      // Otra identidad = otras conversaciones. Nada de arrastrar el chat ajeno.
      matches: [],
      matchesAt: null,
      chat: null,
      matchError: null,
    });
    if (api !== null && presence !== null) {
      // Una sesión nueva (claim/takeover) nace visible y sin presencia viva: se
      // re-registra en el acto y, si el usuario estaba en ghost, se reaplica.
      await api
        .presence(presence, preferredVisibility === 'ghost' ? 'ghost' : undefined)
        .catch(() => undefined);
    }
    await refreshRows();
    await refreshDiscovery();
    await loadSelf();
    await connectStream();
    startHeartbeat();
    startPingPoll();
    void refreshBlocks();
    void refreshNotifications();
    void refreshMatches();
  };

  /**
   * Abre la sesión en la región de la zona y registra la presencia con la que se
   * arranca: el punto si hay un gesto de ubicación, la zona demo si no.
   *
   * Es el único camino que crea sesión, así que la región siempre es la de una
   * zona del catálogo: no hay una "región por defecto" que pueda aparecer.
   */
  const openSessionWith = async (zoneKey: string, geoPoint: GeoPoint | null): Promise<boolean> => {
    if (api === null) {
      return false;
    }
    const regionKey = regionForZone(zoneKey);
    if (regionKey === null) {
      set({ status: 'needs-zone', transport: 'none', zonePrompt: 'initial' });
      emitDataset();
      return false;
    }
    set({ status: 'connecting', transport: 'none', notice: null, error: null });
    let session: LiveState['session'];
    try {
      // Sin `demoSlot`: el backend toma el primer slot libre y, si los 10 están
      // ocupados, entra como invitado. Nunca hay que adivinar un slot.
      session = await api.openSession(regionKey);
    } catch (error) {
      // Un host que no resuelve no es un error de sesión: si la base en uso salió
      // del storage, primero se descarta el override y se reintenta contra el
      // build. El flag del controlador garantiza un solo reintento.
      if (isNetworkFailure(error) && healApiOverride()) {
        return openSessionWith(zoneKey, geoPoint);
      }
      failures = 0;
      set({
        status: 'offline',
        transport: 'none',
        notice: noticeFor(error),
        error: error instanceof LiveApiError ? error.code : null,
        session: null,
        location: null,
      });
      emitDataset();
      return false;
    }
    applyZone(zoneKey);
    api.setToken(session.token);
    set({ session, zoneKey, zonePrompt: null });
    return activateSession(session, zoneKey, geoPoint);
  };

  /**
   * Todo lo que sigue a tener una sesión: presencia, primera foto, stream y
   * latidos. Lo comparten el arranque demo y el login real; la única diferencia
   * es de dónde salió el token.
   */
  /**
   * Arranca los bucles de una sesión ya conectada. Lo comparten la demo (después
   * de su presencia) y la cuenta (después del primer GPS): sin heartbeat la
   * presencia vence a los 12 s, y sin stream/poll no hay radar en vivo.
   */
  const startLiveLoops = async (): Promise<void> => {
    await connectStream();
    startHeartbeat();
    startPingPoll();
    void refreshRows().then(loadSelf);
    void refreshBlocks();
    void refreshNotifications();
    void refreshMatches();
  };

  const activateSession = async (
    session: NonNullable<LiveState['session']>,
    zoneKey: string,
    geoPoint: GeoPoint | null,
  ): Promise<boolean> => {
    log(
      `[geo] session region=${session.regionKey} slot=${session.demoSlot ?? 'invitado'} profile=${session.profileId}`,
    );
    // Una cuenta real no tiene presencia demo: el gate de ubicación pide GPS.
    // Un invitado (sourceType guest) sigue el camino demo de siempre.
    if (session.demoSlot === null && session.sourceType === 'human') {
      set({ status: 'idle', location: null, point: null, presenceZoneKey: null });
      void refreshRows().then(loadSelf);
      return true;
    }
    try {
      const target: PresenceTarget = geoPoint === null ? { demoZoneKey: zoneKey } : { point: geoPoint };
      // Una sesión nueva nace `visible`: la elección persistida se reaplica acá,
      // en el primer `PUT`. Los latidos posteriores la omiten.
      const initialVisibility = preferredVisibility === 'ghost' ? 'ghost' : undefined;
      const location = await registerPresence(target, zoneKey, initialVisibility);
      set({ location, point: location === 'gps' ? geoPoint : null });
      syncTracking();
      await refreshDiscovery();
    } catch (error) {
      degrade(error);
      return false;
    }
    await startLiveLoops();
    return true;
  };

  return {
    getSettings: () => settings,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start: async () => {
      if (settings === null || api === null) {
        set({ status: 'offline', transport: 'none', notice: 'unconfigured' });
        return false;
      }
      if (isConnected(state.status) || state.status === 'connecting') {
        return true;
      }
      /**
       * Sin zona no se abre nada. La única forma de arrancar en `mx`/`co` es una
       * zona elegida (ahora o en una visita anterior): no hay default mudo, y la
       * ubicación no se pide sin un gesto.
       */
      if (zone === null || regionForZone(zone) === null) {
        set({
          status: 'needs-zone',
          transport: 'none',
          notice: null,
          error: null,
          location: null,
          point: null,
          zonePrompt: 'initial',
        });
        emitDataset();
        return false;
      }
      return openSessionWith(zone, null);
    },
    loginWithGoogle: async (idToken) => {
      if (settings === null || api === null) {
        set({ status: 'offline', transport: 'none', notice: 'unconfigured' });
        return { ok: false, code: 'unconfigured', onboardingRequired: false };
      }
      const zoneKey = zone ?? ports.initialZoneKey ?? 'cdmx';
      const regionKey = regionForZone(zoneKey);
      if (regionKey === null) {
        set({ status: 'needs-zone', transport: 'none', zonePrompt: 'initial' });
        return { ok: false, code: 'ZONE_UNKNOWN', onboardingRequired: false };
      }
      set({ status: 'connecting', transport: 'none', notice: null, error: null });
      try {
        const session = await api.loginWithGoogle(idToken, regionKey);
        applyZone(zoneKey);
        api.setToken(session.token);
        set({ session, zoneKey, zonePrompt: null, presenceZoneKey: null });
        await activateSession(session, zoneKey, null);
        saveSession(session);
        return { ok: true, code: null, onboardingRequired: session.onboardingRequired === true };
      } catch (error) {
        failures = 0;
        set({
          status: 'offline',
          transport: 'none',
          notice: noticeFor(error),
          error: error instanceof LiveApiError ? error.code : null,
          session: null,
          location: null,
        });
        emitDataset();
        return {
          ok: false,
          code: error instanceof LiveApiError ? error.code : null,
          onboardingRequired: false,
        };
      }
    },
    uploadPhoto: async (data) => {
      if (api === null || state.session === null) {
        return { ok: false, code: 'UNAUTHENTICATED' };
      }
      try {
        const row = await api.uploadPhoto(data);
        set({ self: row, selfSource: 'me' });
        return { ok: true, code: null };
      } catch (error) {
        return { ok: false, code: error instanceof LiveApiError ? error.code : null };
      }
    },
    updateMe: async (patch) => {
      if (api === null || state.session === null) {
        return { ok: false, code: 'UNAUTHENTICATED' };
      }
      try {
        const row = await api.updateMe(patch);
        set({
          self: row,
          selfSource: 'me',
          session:
            state.session.onboardingRequired === true
              ? { ...state.session, onboardingRequired: false }
              : state.session,
        });
        return { ok: true, code: null };
      } catch (error) {
        return { ok: false, code: error instanceof LiveApiError ? error.code : null };
      }
    },
    resume: async (session) => {
      if (session === null || settings === null || api === null) return false;
      const zoneKey = session.regionKey === 'co' ? 'bogota' : 'cdmx';
      applyZone(zoneKey);
      api.setToken(session.token);
      set({ session, zoneKey, zonePrompt: null, status: 'idle' });
      return activateSession(session, zoneKey, null);
    },
    deleteAccount: async () => {
      if (api === null) return { ok: false, code: 'unconfigured' };
      try {
        await api.deleteMe();
      } catch (error) {
        return { ok: false, code: error instanceof LiveApiError ? error.code : null };
      }
      clearSession();
      await closeSession(true);
      zone = null;
      state = emptyLiveState();
      notify();
      emitDataset();
      return { ok: true, code: null };
    },
    stop: async () => {
      const hadSession = state.session !== null;
      await closeSession(true);
      zone = null;
      state = emptyLiveState();
      notify();
      emitDataset();
      if (api !== null && hadSession) {
        await api.logout().catch(() => undefined);
      }
    },
    requestLocation: async () => {
      if (api === null || ports.requestPoint === undefined) {
        return;
      }
      const geo = await ports.requestPoint();
      diagnose({
        geo: geo.status,
        accuracyM: geo.status === 'ok' ? geo.accuracyM : null,
      });
      if (geo.status !== 'ok') {
        log(`[geo] request=${geo.status} zone=${zone ?? 'none'}`);
        // La sesión (si existe) sigue con su zona demo; el sheet explica el motivo.
        set({ zonePrompt: failureCause(geo.status) });
        return;
      }
      const zoneKey = zoneForPoint(geo.point);
      const current = state.session;
      const account = isAccountSession(current);
      log(
        `[geo] request=ok accuracy=${geo.accuracyM === null ? 'desconocida' : `${geo.accuracyM}m`} zone=${zoneKey ?? 'none'} account=${account}`,
      );
      // Una cuenta real no se filtra acá: manda `{point}` siempre y el server
      // decide región y zona (puede mudarla de región; `zoneKey:null` con
      // `fallbackRequired:false` es una respuesta válida y la cuenta sigue en
      // GPS). Un invitado sí necesita la zona antes de abrir sesión: sin región
      // no hay sesión que abrir.
      if (zoneKey === null && !account) {
        set({ zonePrompt: 'outside-zone', point: null });
        return;
      }
      const regionKey = zoneKey === null ? null : regionForZone(zoneKey);
      if (regionKey === null && !account) {
        set({ zonePrompt: 'outside-zone' });
        return;
      }
      if (current === null) {
        if (zoneKey === null) return;
        applyZone(zoneKey);
        await openSessionWith(zoneKey, geo.point);
        return;
      }
      if (!account && zoneKey !== null && current.regionKey !== regionKey) {
        // La zona del punto es de otra región: una sesión demo no sirve.
        await closeSession(true);
        if (api !== null) {
          await api.logout().catch(() => undefined);
        }
        applyZone(zoneKey);
        await openSessionWith(zoneKey, geo.point);
        return;
      }
      try {
        if (zoneKey !== null) applyZone(zoneKey);
        const location = await registerPresence({ point: geo.point }, zoneKey);
        set({ location, point: location === 'gps' ? geo.point : null });
        syncTracking();
        await refreshDiscovery();
        // Una cuenta recién ubicada todavía no tiene stream ni heartbeat: sin
        // esto la presencia vence a los 12 s y el radar queda vacío.
        if (
          location === 'gps' &&
          current.demoSlot === null &&
          current.sourceType === 'human' &&
          state.status === 'idle'
        ) {
          await startLiveLoops();
        }
      } catch (error) {
        failures += 1;
        if (failures >= 2) {
          degrade(error);
        }
      }
    },
    chooseZone: async (zoneKey) => {
      if (api === null) {
        return;
      }
      const regionKey = regionForZone(zoneKey);
      if (regionKey === null) {
        return;
      }
      // La elección se persiste antes de abrir: si la API está caída, recargar
      // respeta lo que el usuario eligió en vez de volver a preguntar.
      applyZone(zoneKey);
      const current = state.session;
      if (current !== null && current.regionKey === regionKey) {
        // Misma región: sólo cambia la zona demo de la presencia.
        try {
          presence = { demoZoneKey: zoneKey };
          const result = await api.presence(presence);
          // La presencia vuelve a ser la zona demo: el punto del GPS ya no
          // representa la presencia y no debe seguir centrando el mapa.
          set({
            presenceZoneKey: result.zoneKey,
            location: 'demo',
            point: null,
            notice: null,
            zonePrompt: null,
            error: null,
          });
          syncTracking();
          await refreshDiscovery();
        } catch (error) {
          failures += 1;
          if (failures >= 2) {
            degrade(error);
          }
        }
        return;
      }
      if (current !== null) {
        // Otra región: cerrar y abrir de nuevo. Mandar presencia de `co` con un
        // token `mx` sólo devolvería `fallbackRequired` y dejaría al usuario en
        // la ciudad equivocada.
        await closeSession(true);
        if (api !== null) {
          await api.logout().catch(() => undefined);
        }
      }
      await openSessionWith(zoneKey, null);
    },
    openZoneSheet: () => {
      if (state.zonePrompt !== null) {
        return;
      }
      set({ zonePrompt: zone === null ? 'initial' : 'outside-zone' });
    },
    dismissZoneSheet: () => {
      set({ zonePrompt: null });
    },
    refresh: async () => {
      await refreshDiscovery().catch((error: unknown) => {
        if (networkOffline) {
          return;
        }
        failures += 1;
        if (failures >= 2) {
          degrade(error);
        }
      });
    },
    setNetworkOnline: (online) => {
      if (online) {
        void resumePresence();
        return;
      }
      // Idempotente: el provider espeja el mismo valor en cada render.
      if (networkOffline) {
        return;
      }
      pausePresence();
    },
    resumePresence,
    refreshAll,
    refreshRows,
    refreshPings,
    sendPing: async (targetProfileId) => {
      if (api === null || state.session === null) {
        return { ok: false, code: 'NO_SESSION', status: null, matchId: null };
      }
      try {
        const ping = await api.createPing(targetProfileId);
        set({ pingError: null });
        await refreshPings();
        if (ping.status === 'accepted') {
          // Sin esta foto la bandeja de matches todavía no tiene el match y la
          // UI no puede ofrecer "Abrir chat" en el acto.
          await refreshMatches();
        }
        return { ok: true, code: null, status: ping.status, matchId: ping.matchId };
      } catch (error) {
        return pingFailure(error);
      }
    },
    acceptPing: async (pingId) => {
      if (api === null || state.session === null) {
        return { ok: false, code: 'NO_SESSION', status: null, matchId: null };
      }
      try {
        const match = await api.acceptPing(pingId);
        set({ pingError: null });
        await refreshPings();
        // Mismo motivo que en el ping: el match recién creado tiene que estar en
        // la bandeja para que el CTA "Abrir chat" funcione sin esperar al stream.
        await refreshMatches();
        return { ok: true, code: null, status: 'accepted', matchId: match.id };
      } catch (error) {
        // El estado que diga el server manda: un accept repetido es 409 y la
        // bandeja se refresca igual para mostrar el estado real.
        const failure = pingFailure(error);
        await refreshPings();
        return failure;
      }
    },
    rejectPing: async (pingId) => {
      if (api === null || state.session === null) {
        return { ok: false, code: 'NO_SESSION', status: null, matchId: null };
      }
      try {
        await api.rejectPing(pingId);
        set({ pingError: null });
        await refreshPings();
        return { ...PING_OK, status: 'rejected', matchId: null };
      } catch (error) {
        const failure = pingFailure(error);
        await refreshPings();
        return failure;
      }
    },
    setVisibility,
    refreshBlocks,
    block,
    unblock,
    report,
    refreshNotifications,
    markNotificationsRead,
    refreshMatches,
    openChat,
    closeChat,
    loadMoreMessages,
    refreshChat,
    sendChatMessage,
    resetSelf: async () => {
      if (api === null) {
        return { ok: false, code: 'NO_API' };
      }
      if (state.session === null) {
        return { ok: false, code: 'NO_SESSION' };
      }
      try {
        await api.resetSelf();
      } catch (error) {
        return { ok: false, code: safeCode(error) };
      }
      // La sesión ya no existe en el server: se limpia el borde local y se
      // vuelve a preguntar la zona. El catálogo del build sigue intacto.
      await closeSession(true);
      zone = null;
      preferredVisibility = 'visible';
      api.setToken(null);
      ports.onVisibilityChange?.('visible');
      set({
        status: 'needs-zone',
        transport: 'none',
        zonePrompt: 'initial',
        notice: null,
        error: null,
      });
      emitDataset();
      return ACTION_OK;
    },
    setFilters: (next) => {
      const nextKey = JSON.stringify(queryFor(next));
      const sameFilters = nextKey === queryKey;
      filters = next;
      queryKey = nextKey;
      if (sameFilters || !isConnected(state.status)) {
        return;
      }
      void refreshDiscovery().catch((error: unknown) => {
        failures += 1;
        if (failures >= 2) {
          degrade(error);
        }
      });
    },
    claim: async (slot) => {
      const regionKey = state.session?.regionKey ?? regionForZone(zone);
      if (api === null || state.session === null || regionKey === null) {
        return { ok: false, code: 'NO_SESSION' };
      }
      try {
        const session = await api.claimSlot(regionKey, slot);
        await afterSlotChange(session);
        return { ok: true, code: null };
      } catch (error) {
        return { ok: false, code: error instanceof LiveApiError ? error.code : 'NETWORK' };
      }
    },
    takeover: async (slot) => {
      const regionKey = state.session?.regionKey ?? regionForZone(zone);
      if (api === null || state.session === null || regionKey === null) {
        return { ok: false, code: 'NO_SESSION' };
      }
      try {
        const session = await api.takeover(regionKey, slot);
        await afterSlotChange(session);
        return { ok: true, code: null };
      } catch (error) {
        return { ok: false, code: error instanceof LiveApiError ? error.code : 'NETWORK' };
      }
    },
  };
}
