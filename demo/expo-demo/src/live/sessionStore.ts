import type { LiveSession } from './types';

/**
 * Persistencia de la sesión de una **cuenta real**.
 *
 * Web: `sessionStorage` (vive mientras la pestaña esté abierta; no es
 * `localStorage` para no dejar el JWT en un disco compartido). Nativo: memoria
 * por ahora; el almacenamiento seguro (`expo-secure-store`) entra con el slice
 * de Android. La demo por slots no se persiste: su sesión es efímera a propósito.
 */
const KEY = 'nearbyig.session';
const hasSessionStorage =
  typeof globalThis !== 'undefined' &&
  typeof (globalThis as { sessionStorage?: Storage }).sessionStorage !== 'undefined';
let memory: LiveSession | null = null;

function isSession(value: unknown): value is LiveSession {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row['token'] === 'string' &&
    row['token'] !== '' &&
    typeof row['expiresAt'] === 'string' &&
    typeof row['regionKey'] === 'string' &&
    typeof row['profileId'] === 'string' &&
    (row['sourceType'] === 'human' || row['sourceType'] === 'guest') &&
    (row['demoSlot'] === null || typeof row['demoSlot'] === 'number') &&
    (row['onboardingRequired'] === undefined || typeof row['onboardingRequired'] === 'boolean')
  );
}

export function saveSession(session: LiveSession): void {
  memory = session;
  if (!hasSessionStorage) return;
  try {
    globalThis.sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Modo privado/storage lleno: la sesión sigue en memoria.
  }
}

export function loadSession(): LiveSession | null {
  if (!hasSessionStorage) return memory;
  try {
    const raw = globalThis.sessionStorage.getItem(KEY);
    if (raw === null) return memory;
    const parsed: unknown = JSON.parse(raw);
    if (isSession(parsed) && new Date(parsed.expiresAt).getTime() > Date.now()) {
      memory = parsed;
      return parsed;
    }
    globalThis.sessionStorage.removeItem(KEY);
    return null;
  } catch {
    return memory;
  }
}

export function clearSession(): void {
  memory = null;
  if (!hasSessionStorage) return;
  try {
    globalThis.sessionStorage.removeItem(KEY);
  } catch {
    // Nada que limpiar.
  }
}
