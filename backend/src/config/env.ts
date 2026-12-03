/**
 * Configuración del proceso, leída una sola vez al arrancar.
 *
 * Reglas:
 *   * En producción no hay defaults para secretos: si faltan, el proceso no
 *     arranca. Fallar al boot es más barato que fallar en la primera request.
 *   * En desarrollo los defaults son explícitos y apuntan a `localhost`
 *     (el `db` del compose). No hay secretos reales en el repo.
 */

export type NodeEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  readonly port: number;
  readonly databaseUrl: string;
  readonly jwtSecret: string;
  /** Vida del JWT y de la fila de `sessions`, en segundos. */
  readonly sessionTtlSeconds: number;
  /** Slots demo por región: el contrato fija 10. */
  readonly slotCount: number;
  /**
   * Vida del ticket de `GET /events`: el contrato fija 30 s.
   *
   * No se lee de `process.env` a propósito: un ticket que vive más que lo
   * declarado es una fuga silenciosa, y el valor no es una decisión de
   * operación sino del contrato.
   */
  readonly streamTicketTtlSeconds: number;
  /**
   * Vida de una presencia (`PUT /presence`): el plan fija 12 s.
   *
   * Igual que el ticket: no se lee de `process.env`. Una presencia que vive más
   * de lo declarado aparece en el radar de los demás sin que su dueño lo sepa,
   * así que no es una perilla de operación sino parte del contrato.
   */
  readonly presenceTtlSeconds: number;
  /**
   * Eventos retenidos por región: debajo de eso, el cursor está `CURSOR_EXPIRED`.
   *
   * Con la densidad tope de la demo (10 humanos, una presencia por latido) son
   * pocos eventos por minuto: 5000 da una ventana amplia para que un cliente
   * que se cayó pueda reanudar sin perder el hilo. Más retención es más tabla;
   * menos, más `410` en la cara del cliente.
   */
  readonly eventRetention: number;
  /**
   * Keepalive del SSE: el contrato fija 15 s (`paths/events.yaml`).
   *
   * Un proxy que corta una conexión ociosa a los 30-60 s es la norma; 15 s deja
   * dos latidos dentro de esa ventana.
   */
  readonly sseHeartbeatMs: number;
  /** Región que se usa cuando `POST /auth/demo-session` no recibe body. */
  readonly defaultRegionKey: string;
  /**
   * Orígenes de navegador permitidos por CORS, ya normalizados.
   *
   * Una allowlist y no `*`: la demo expone sesiones y pide `Authorization`, así
   * que "cualquier origen" es una puerta abierta que además impide razonar sobre
   * quién llama. Lista vacía = CORS apagado (el navegador no puede llamar la API;
   * `curl` y el backend sí).
   */
  readonly corsAllowedOrigins: readonly string[];
  /**
   * Aceptar túneles de ngrok además de la allowlist. Sólo en desarrollo/test:
   * en producción los orígenes son exactamente los declarados.
   */
  readonly corsAllowTunnelOrigins: boolean;
  /**
   * Secreto de operador para `POST /demo/reset` (reset global). Cadena vacía =
   * no configurado: en desarrollo el endpoint queda abierto (es el comando de
   * §11, se usa desde una terminal local) y en producción se **rechaza** salvo
   * que alguien lo configure. Ver `ResetService`.
   */
  readonly demoResetToken: string;
  /**
   * Ventana mínima entre resets globales, en ms. `0` desactiva el throttle.
   *
   * PS-11 pide uno cada 10 s. En desarrollo/test es 0 a propósito: la suite de
   * integración resetea el mundo entre casos y un throttle la haría fallar por
   * tiempo, no por comportamiento. En producción es el valor del contrato.
   */
  readonly demoResetMinIntervalMs: number;
  /**
   * Client IDs de Google aceptados como `aud` del ID token. Lista vacía =
   * login con Google apagado: `POST /auth/google` responde 501 y la demo sigue
   * entrando por slots. No es un secreto: viaja en el bundle del cliente.
   */
  readonly googleClientIds: readonly string[];
  /** Directorio donde viven las fotos subidas (volumen montado). */
  readonly mediaDir: string;
  /** Tope de bytes por foto. */
  readonly mediaMaxBytes: number;
}

export const DEV_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-me';
export const DEV_DATABASE_URL = 'postgres://nearbyig:nearbyig@localhost:5432/nearbyig';

/** `DEMO_RESET_MIN_INTERVAL_MS` del contrato (PS-11): uno cada 10 s. */
export const PRODUCTION_DEMO_RESET_MIN_INTERVAL_MS = 10_000;

/**
 * Orígenes del front local, que es lo que la demo necesita para correr sin
 * configuración:
 *
 *   * `8081` — `expo start` (Expo web dev, el camino principal del plan),
 *   * `4173` — `npx serve@14 site -l 4173` (el export servido, `demo/README.md`),
 *   * `8080` — el puerto de un `http.server`/`serve` cualquiera sobre el export.
 *
 * El origen de GitHub Pages sí está: la demo se prueba desde
 * `https://luisplata.github.io/NearbyIG/expo/` con el backend en un túnel, y el
 * navegador compara el `Origin` de la página (sin path) contra esta lista. Si el
 * despliegue cambia de cuenta u organización, se agrega por entorno
 * (`CORS_ALLOWED_ORIGINS=https://otro.github.io`).
 */
export const DEV_CORS_ORIGINS: readonly string[] = [
  'http://localhost:8081',
  'http://localhost:4173',
  'http://localhost:8080',
  'https://luisplata.github.io',
];

/**
 * Túneles de desarrollo: probar la demo desde el móvil sin publicar nada.
 *
 * Un túnel de ngrok cambia de subdominio en cada sesión, así que no se puede
 * declarar en `CORS_ALLOWED_ORIGINS` sin editar el entorno cada vez. Se aceptan
 * por patrón y **sólo en desarrollo/test**: en producción la lista vuelve a ser
 * exactamente la que alguien declaró.
 *
 * Ojo con cuál origen importa: el navegador manda el `Origin` de la **página**
 * que sirve el JS (el túnel del `expo export`), no el de la API. Si la app se
 * abre en `https://<algo>.ngrok-free.app` y llama a `https://<otro>.ngrok-free.app`,
 * las dos cosas son túneles y la que tiene que estar permitida es la primera.
 */
export const DEV_TUNNEL_ORIGIN_PATTERNS: readonly RegExp[] = [
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ngrok-free\.app$/i,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ngrok-free\.dev$/i,
  /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.ngrok\.io$/i,
];

/** `true` si el origen es un túnel de ngrok (siempre `https`). */
export function isTunnelOrigin(origin: string): boolean {
  return DEV_TUNNEL_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

/**
 * Decisión de CORS para un `Origin`: allowlist exacta o, en desarrollo, túnel.
 *
 * Es una función y no un array porque una allowlist de strings no expresa
 * subdominios. No cambia la garantía: sigue sin haber `*` y sigue sin
 * credenciales (la demo autentica con Bearer).
 */
export function isAllowedCorsOrigin(
  origin: string,
  allowedOrigins: readonly string[],
  allowTunnelOrigins: boolean,
): boolean {
  if (allowedOrigins.includes(origin)) {
    return true;
  }
  return allowTunnelOrigins && isTunnelOrigin(origin);
}

/** `scheme://host[:port]`, sin path ni barra final: es lo que manda el browser. */
const ORIGIN_PATTERN = /^https?:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/i;

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];

function parseNodeEnv(raw: string | undefined): NodeEnv {
  const value = (raw ?? 'development').trim();
  if (!NODE_ENVS.includes(value as NodeEnv)) {
    throw new Error(`NODE_ENV inválido: "${value}". Valores: ${NODE_ENVS.join(', ')}`);
  }
  return value as NodeEnv;
}

/**
 * `CORS_ALLOWED_ORIGINS` → lista de orígenes.
 *
 * En desarrollo y test el default son los tres puertos del front local. En
 * producción **no hay default**: mientras nadie declare el origen de la demo
 * pública (S6), el navegador no puede llamar la API y el boot lo avisa. Un
 * default de conveniencia en producción sería un origen que nadie eligió.
 *
 * `*` se rechaza explícitamente: aceptarlo convertiría la allowlist en su
 * contrario sin cambiar el nombre de la variable. Un origen con path o barra
 * final también: el browser manda `scheme://host[:port]` y nada más, así que
 * "casi el mismo string" sólo produce 403 imposibles de diagnosticar.
 */
function parseCorsOrigins(raw: string | undefined, isProduction: boolean): readonly string[] {
  const value = raw?.trim() ?? '';
  if (value === '') return isProduction ? [] : DEV_CORS_ORIGINS;

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');

  for (const origin of origins) {
    if (origin === '*') {
      throw new Error('CORS_ALLOWED_ORIGINS no admite "*": declaré los orígenes, uno por coma.');
    }
    if (!ORIGIN_PATTERN.test(origin)) {
      throw new Error(
        `origen inválido en CORS_ALLOWED_ORIGINS: "${origin}". Forma: scheme://host[:port], sin path ni barra final.`,
      );
    }
  }
  return origins;
}

/**
 * `GOOGLE_CLIENT_IDS` → allowlist de audiences. Un client ID de Google termina
 * en `.apps.googleusercontent.com`; cualquier otra cosa es un typo que haría
 * fallar todos los logins con un 401 opaco, así que se rechaza al boot.
 */
function parseGoogleClientIds(raw: string | undefined): readonly string[] {
  const value = raw?.trim() ?? '';
  if (value === '') return [];
  const ids = value
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');
  for (const id of ids) {
    if (!/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(id)) {
      throw new Error(
        `GOOGLE_CLIENT_IDS tiene un id inválido: "${id}". Debe terminar en .apps.googleusercontent.com.`,
      );
    }
  }
  return ids;
}

function parseInteger(name: string, raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} inválido: "${raw}". Entero entre ${min} y ${max}.`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(env.NODE_ENV);
  const isProduction = nodeEnv === 'production';

  const databaseUrl = env.DATABASE_URL?.trim() ?? '';
  if (databaseUrl === '' && isProduction) {
    throw new Error('DATABASE_URL es obligatoria en producción');
  }

  const jwtSecret = env.JWT_SECRET?.trim() ?? '';
  if (isProduction) {
    if (jwtSecret.length < 32) {
      throw new Error('JWT_SECRET es obligatoria en producción y debe tener al menos 32 caracteres');
    }
  }

  // Un secreto de operador corto es peor que ninguno: da la sensación de estar
  // protegido. Si está, se exige largo de verdad; si no está, la política de
  // `ResetService` decide (abierto en local, cerrado en producción).
  const demoResetToken = env.DEMO_RESET_TOKEN?.trim() ?? '';
  if (demoResetToken !== '' && demoResetToken.length < 24) {
    throw new Error('DEMO_RESET_TOKEN debe tener al menos 24 caracteres (o quedar vacío para no usarlo).');
  }

  return {
    nodeEnv,
    isProduction,
    port: parseInteger('PORT', env.PORT, 3000, 1, 65_535),
    databaseUrl: databaseUrl === '' ? DEV_DATABASE_URL : databaseUrl,
    jwtSecret: jwtSecret === '' ? DEV_JWT_SECRET : jwtSecret,
    sessionTtlSeconds: parseInteger('SESSION_TTL_SECONDS', env.SESSION_TTL_SECONDS, 7200, 60, 86_400),
    slotCount: 10,
    streamTicketTtlSeconds: 30,
    presenceTtlSeconds: 12,
    eventRetention: 5_000,
    sseHeartbeatMs: 15_000,
    defaultRegionKey: (env.DEFAULT_REGION_KEY?.trim() || 'mx').toLowerCase(),
    corsAllowedOrigins: parseCorsOrigins(env.CORS_ALLOWED_ORIGINS, isProduction),
    corsAllowTunnelOrigins: !isProduction,
    demoResetToken,
    demoResetMinIntervalMs: isProduction
      ? parseInteger(
          'DEMO_RESET_MIN_INTERVAL_MS',
          env.DEMO_RESET_MIN_INTERVAL_MS,
          PRODUCTION_DEMO_RESET_MIN_INTERVAL_MS,
          0,
          3_600_000,
        )
      : 0,
    googleClientIds: parseGoogleClientIds(env.GOOGLE_CLIENT_IDS),
    mediaDir: env.MEDIA_DIR?.trim() || '/media',
    mediaMaxBytes: parseInteger('MEDIA_MAX_BYTES', env.MEDIA_MAX_BYTES, 5 * 1024 * 1024, 1024, 50 * 1024 * 1024),
  };
}
