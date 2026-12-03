import * as SecureStore from 'expo-secure-store';

import type { LiveSession } from './types';

/**
 * Persistencia de la sesión de una **cuenta real** — versión nativa.
 *
 * `expo-secure-store` guarda el JWT en el almacenamiento cifrado del sistema,
 * no en AsyncStorage (texto plano). Las escrituras van en segundo plano: el
 * provider las dispara y no bloquea el arranque.
 */
const KEY = 'nearbyig.session';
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
  void SecureStore.setItemAsync(KEY, JSON.stringify(session)).catch(() => undefined);
}

export async function loadSession(): Promise<LiveSession | null> {
  if (memory !== null) return memory;
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isSession(parsed) && new Date(parsed.expiresAt).getTime() > Date.now()) {
      memory = parsed;
      return parsed;
    }
    void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
    return null;
  } catch {
    return memory;
  }
}

export function clearSession(): void {
  memory = null;
  void SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
