/**
 * Copy del modo live.
 *
 * **Por qué acá y no en `demo/shared/copy.json`.** El catálogo es la fuente
 * única del artefacto publicado y el `datasetId` sale de su contenido: agregar
 * claves mueve el hash y obliga a reescribir el `datasetId` de
 * `test/golden/expected.json`. El modo live no existe en ese artefacto, así que
 * sus textos viven con el código que los usa.
 * Todo lo que ya está en el catálogo se reutiliza por `fmt()`: nombres de
 * intención, `status.*`, `a11y.profileDot`, títulos de pantalla.
 *
 * No hay copy de "Mock" ni de "Live" como chips: en el build publicado el
 * dataset no es una elección visible, y cuando hay API la sesión arranca sola.
 *
 * **Un texto por causa.** El pedido de ubicación puede fallar por cinco motivos
 * distintos y el usuario necesita saber cuál para poder destrabarlo: el mensaje
 * genérico de antes ("seguimos en la zona demo") no decía si el permiso estaba
 * bloqueado, si el navegador no la soporta o si estaba fuera de México y
 * Colombia.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const liveCopy = defineCopy({
  es: {
    liveBadge: 'Modo de datos: {mode}',
    statusDataset: 'dataset local',
    statusNeedsZone: 'elegí una zona demo',
    statusConnecting: 'conectando…',
    statusLive: 'en vivo',
    statusPolling: 'en vivo por polling',
    statusOffline: 'sin conexión',
    notConfigured: 'live no configurado',
    notConfiguredHint: 'Falta EXPO_PUBLIC_API_URL en este build: la demo usa el dataset local.',
    sessionLine: 'región {region} · {profileId} · {slot}',
    slot: 'slot {slot}',
    guest: 'invitado',
    profiles: '{count} perfiles',
    transportSse: 'stream',
    transportPolling: 'polling',
    retry: 'Reintentar',
    noticeUnreachable: 'No se pudo abrir la sesión live. Seguimos con el dataset local.',
    noticeSessionLost:
      'La sesión se cerró (la tomó otra pestaña). Seguimos con el dataset local.',
    noticeDegraded: 'Se cortó el stream: seguimos actualizando por polling.',
    // Sin conexión del device, distinto de "no se pudo abrir la sesión" (API
    // caída con red arriba). Nunca "sin red".
    noticeNoNetwork: 'Sin conexión: no podemos ver quién está en línea ahora.',
    onlineOnlyOfflineHint:
      'Sin conexión sólo hay perfiles de referencia: este filtro vuelve al reconectar.',
    gps: 'GPS',
    demoZone: 'zona demo',
    demoZoneIn: 'zona demo ({zone})',
    useMyLocation: 'Usar mi ubicación',
    geolocationOutside:
      'Estás fuera de la zona demo: el mapa y las distancias son de la zona demo.',

    // Gate de ubicación para cuentas reales. La demo conserva su selector de zona.
    locationTitle: 'Necesitamos tu ubicación',
    locationLead:
      'NearBy usa tu ubicación sólo mientras usás la app, para mostrar gente cerca. No se guarda ni se comparte.',
    locationRequired: 'Tu cuenta usa ubicación real. El modo de zona demo es sólo para la demo.',
    locationCta: 'Usar mi ubicación',
    locationSearching: 'Buscando tu ubicación…',
    locationRetry: 'Reintentar',
    locationSettings: 'Abrir ajustes',
    locationLogout: 'Cerrar sesión',
    locationOutside: 'NearBy todavía no está disponible en tu zona.',
    locationUnsupported: 'Este dispositivo o navegador no entrega la ubicación.',
    locationInsecure: 'La app tiene que estar en HTTPS para pedir la ubicación.',

    // Sheet de zona: la puerta de entrada cuando no hay ubicación utilizable.
    zoneTitle: 'Zona de la demo',
    zoneLead: 'No pudimos usar tu ubicación. Elegí una zona para la demo.',
    zoneLeadInitial: 'Elegí una zona para la demo o usá tu ubicación para ver distancias reales.',
    causeDenied: 'El navegador tiene la ubicación bloqueada para este sitio.',
    causeUnavailable: 'La ubicación no está disponible en este momento.',
    causeTimeout: 'La ubicación tardó demasiado en responder.',
    causeUnsupported: 'Este navegador no entrega la ubicación.',
    causeInsecure: 'El sitio no está en HTTPS, así que el navegador no entrega la ubicación.',
    causeOutside: 'Tu ubicación está fuera de México y Colombia.',
    unblockHint:
      'Para destrabarlo, tocá el candado de la barra de direcciones y habilitá la ubicación para este sitio.',
    zoneSwitchNote: 'Elegir una zona de otra región cierra esta sesión y abre una nueva allá.',
    zoneCdmx: 'Cancún, México',
    zoneBogota: 'Bogotá, Colombia',
    zoneCdmxShort: 'Cancún',
    zoneBogotaShort: 'Bogotá',
    changeZone: 'Cambiar zona',
    chooseZone: 'Elegir zona',
    notNow: 'Ahora no',

    // Debug del flujo de ubicación: discreto, sin coordenadas.
    debugToggle: 'debug',
    debugTitle: 'Diagnóstico de ubicación',
    debugGeo: 'geo: {geo} · precisión {accuracy}',
    debugPresence: 'presence: {status} · zona {zone} · fallback {fallback}',
    debugSession: 'sesión: {region} · {slot}',
    debugZone: 'zona: {zone}',
    none: '—',
    yes: 'sí',
    no: 'no',

    pickerTitle: 'Perfiles demo',
    pickerHelp:
      'Un slot en uso lo tiene otra sesión de demo. Podés esperar a que se libere o desalojarla.',
    inUse: 'en uso',
    free: 'libre',
    mine: 'es tu perfil',
    use: 'usar',
    takeover: 'desalojar',
    takeoverConfirm:
      '¿Desalojar la sesión que tiene el slot {slot}? La otra pestaña pierde el token en el acto.',
    confirm: 'Sí, desalojar',
    cancel: 'Cancelar',
    pickerEmpty: 'El backend no devolvió perfiles en esta región.',
    refresh: 'Actualizar',
    claimFailed: 'No se pudo usar el slot ({code}).',
    profilesA11y: 'Perfil {name}, slot {slot}, {state}',

    // Pull-to-refresh: el gesto y el botón son el mismo refresh completo. El
    // primer texto se ve mientras se arrastra pero no alcanza el umbral.
    pull: 'Tirá para actualizar',
    pullRelease: 'Soltá para actualizar',
    pullBusy: 'Actualizando…',

    // Entrada con Google y errores de sesión/onboarding (App los traduce por
    // código). El texto no vive en el catálogo porque la autenticación real no
    // existe en el artefacto publicado.
    authTitle: 'Entrá a NearBy',
    authSubtitle:
      'Entrá con tu cuenta de Google para que tu perfil sea tuyo. Después elegís qué buscás y qué ofrecés.',
    authConnecting: 'Conectando…',
    authContinueGoogle: 'Continuar con Google',
    authDemo: 'Entrar como demo',
    authDemoHint: 'El modo demo usa los perfiles ficticios del barrio, sin cuenta.',
    authError: 'No se pudo iniciar sesión con Google.',
    errorAuthNotConfigured: 'El login con Google todavía no está configurado en el servidor.',
    errorAuthInvalid: 'Google no pudo validar tu cuenta. Probá de nuevo.',
    errorRegionUnavailable: 'La región de la demo no está disponible.',
    errorSessionOpen: 'No pudimos abrir tu sesión. Probá de nuevo.',
    errorValidation: 'Revisá los datos: hay algo que el servidor no aceptó.',
    errorProfileNotFound: 'Tu perfil ya no existe. Volvé a entrar.',
    errorSessionExpired: 'La sesión venció. Volvé a entrar con Google.',
    errorProfileSave: 'No pudimos guardar tu perfil. Probá de nuevo.',
    errorPingShape: 'El ping no vino con la forma esperada.',
    errorMessageShape: 'El mensaje no vino con la forma esperada.',
    errorBlockShape: 'El bloqueo no vino con la forma esperada.',
  },
  en: {
    liveBadge: 'Data mode: {mode}',
    statusDataset: 'local dataset',
    statusNeedsZone: 'choose a demo zone',
    statusConnecting: 'connecting…',
    statusLive: 'live',
    statusPolling: 'live via polling',
    statusOffline: 'offline',
    notConfigured: 'live not configured',
    notConfiguredHint: 'EXPO_PUBLIC_API_URL is missing in this build: the demo uses the local dataset.',
    sessionLine: 'region {region} · {profileId} · {slot}',
    slot: 'slot #{slot}',
    guest: 'guest',
    profiles: '{count} people',
    transportSse: 'SSE',
    transportPolling: 'HTTP polling',
    retry: 'Retry',
    noticeUnreachable: 'Could not open the live session. Continuing with the local dataset.',
    noticeSessionLost: 'The session closed (another tab took it). Continuing with the local dataset.',
    noticeDegraded: 'The stream dropped: we are still refreshing via polling.',
    noticeNoNetwork: 'No connection: we cannot see who is online right now.',
    onlineOnlyOfflineHint:
      'Offline you only see reference profiles: this filter returns when you reconnect.',
    gps: 'GPS',
    demoZone: 'demo zone',
    demoZoneIn: 'demo zone ({zone})',
    useMyLocation: 'Use my location',
    geolocationOutside: 'You are outside the demo zone: the map and distances use the demo zone.',

    locationTitle: 'We need your location',
    locationLead:
      'NearBy uses your location only while you use the app, to show people nearby. It is never stored or shared.',
    locationRequired: 'Your account uses real location. Demo zone mode is only for the demo.',
    locationCta: 'Use my location',
    locationSearching: 'Finding your location…',
    locationRetry: 'Retry',
    locationSettings: 'Open settings',
    locationLogout: 'Sign out',
    locationOutside: 'NearBy is not available in your area yet.',
    locationUnsupported: 'This device or browser does not provide your location.',
    locationInsecure: 'The app must run on HTTPS to request your location.',

    zoneTitle: 'Demo zone',
    zoneLead: 'We could not use your location. Choose a zone for the demo.',
    zoneLeadInitial: 'Choose a zone for the demo or use your location to see real distances.',
    causeDenied: 'The browser has location blocked for this site.',
    causeUnavailable: 'Location is not available right now.',
    causeTimeout: 'Location took too long to respond.',
    causeUnsupported: 'This browser does not provide your location.',
    causeInsecure: 'The site is not on HTTPS, so the browser does not provide your location.',
    causeOutside: 'Your location is outside Mexico and Colombia.',
    unblockHint: 'To unblock it, tap the lock in the address bar and allow location for this site.',
    zoneSwitchNote: 'Choosing a zone in another region closes this session and opens a new one there.',
    zoneCdmx: 'Cancún, Mexico',
    zoneBogota: 'Bogotá, Colombia',
    zoneCdmxShort: 'Cancún',
    zoneBogotaShort: 'Bogotá',
    changeZone: 'Change zone',
    chooseZone: 'Choose zone',
    notNow: 'Not now',

    debugToggle: 'Debug',
    debugTitle: 'Location diagnostics',
    debugGeo: 'geo: {geo} · accuracy {accuracy}',
    debugPresence: 'presence: {status} · zone {zone} · fallback {fallback}',
    debugSession: 'session: {region} · {slot}',
    debugZone: 'zone: {zone}',
    none: '—',
    yes: 'yes',
    no: 'no',

    pickerTitle: 'Demo profiles',
    pickerHelp:
      'A slot in use belongs to another demo session. You can wait for it to free up or take it over.',
    inUse: 'in use',
    free: 'free',
    mine: 'it is your profile',
    use: 'use',
    takeover: 'take over',
    takeoverConfirm:
      'Take over the session holding slot {slot}? The other tab loses its token immediately.',
    confirm: 'Yes, take over',
    cancel: 'Cancel',
    pickerEmpty: 'The backend returned no profiles in this region.',
    refresh: 'Refresh',
    claimFailed: 'Could not use the slot ({code}).',
    profilesA11y: 'Profile {name}, slot {slot}, {state}',

    pull: 'Pull to refresh',
    pullRelease: 'Release to refresh',
    // `Refreshing…` y no la raíz con "up-date": el gate léxico prohíbe la
    // secuencia que contiene el nombre de la función de citas.
    pullBusy: 'Refreshing…',

    authTitle: 'Sign in to NearBy',
    authSubtitle:
      'Sign in with your Google account so your profile is yours. Then you choose what you are looking for and what you offer.',
    authConnecting: 'Connecting…',
    authContinueGoogle: 'Continue with Google',
    authDemo: 'Enter as demo',
    authDemoHint: 'Demo mode uses fictional neighborhood profiles, no account needed.',
    authError: 'Could not sign in with Google.',
    errorAuthNotConfigured: 'Google sign-in is not configured on the server yet.',
    errorAuthInvalid: 'Google could not validate your account. Try again.',
    errorRegionUnavailable: 'The demo region is not available.',
    errorSessionOpen: 'We could not open your session. Try again.',
    errorValidation: 'Check your input: the server rejected something.',
    errorProfileNotFound: 'Your profile no longer exists. Sign in again.',
    errorSessionExpired: 'Your session expired. Sign in with Google again.',
    errorProfileSave: 'We could not save your profile. Try again.',
    errorPingShape: 'The ping did not have the expected shape.',
    errorMessageShape: 'The message did not have the expected shape.',
    errorBlockShape: 'The block did not have the expected shape.',

    'profiles.one': '{count} person',
    'profiles.other': '{count} people',
  },
});

export type LiveCopyKey = keyof typeof liveCopy.es;

/** Texto del copy live: locale activo → ES → `[key]`. */
export const liveText = copyText(liveCopy);
