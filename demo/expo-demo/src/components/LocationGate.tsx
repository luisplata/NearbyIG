import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { liveText } from '../live/liveCopy';
import type { ZonePromptCause } from '../live/types';
import { colors, fontFamily, fontSize, radii, space } from '../theme/theme';

import { Button } from './Button';
import { LiveDebug } from './LiveDebug';

/**
 * Puerta de ubicación para cuentas reales.
 *
 * La demo por slots conserva su selector de zona; una cuenta no: sin GPS no hay
 * radar, y el server rechaza `demoZoneKey` para sesiones con cuenta. El copy
 * explica el motivo concreto (permiso bloqueado, timeout, no disponible,
 * unsupported/insecure) porque un "no hay ubicación" genérico no dice qué
 * destrabar. No existe causa "fuera de zona" para una cuenta: cualquier GPS
 * válido entra al radar.
 */
export function LocationGate({
  reason,
  onRequest,
  onLogout,
}: {
  reason: ZonePromptCause | null;
  onRequest: () => Promise<void>;
  onLogout: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const autoRequested = useRef(false);
  const run = (): void => {
    if (busy) return;
    setBusy(true);
    void onRequest().finally(() => setBusy(false));
  };

  // La cuenta ya decidió que quiere ser vista: se pide la ubicación sola, con
  // loader, en vez de mostrar un botón que pregunte si quiere. Si falla, recién
  // ahí aparece el motivo y el reintento.
  useEffect(() => {
    if (autoRequested.current) return;
    autoRequested.current = true;
    if (reason === null || reason === 'initial') run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canOpenSettings = Platform.OS !== 'web' && (reason === 'denied' || reason === 'insecure');

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Image
          source={require('../../assets/brand/wordmark.png')}
          style={styles.wordmark}
          resizeMode="contain"
          accessible
          accessibilityLabel="NearBy"
        />
        <Text style={styles.title}>{liveText('locationTitle')}</Text>
        <Text style={styles.lead}>{liveText('locationLead')}</Text>
        <Text style={styles.required}>{liveText('locationRequired')}</Text>

        {/* El gate tapa la barra: sin el debug acá no hay forma de reportar qué
            contestó el GPS ni qué dijo el server. Muestra precisión y estado,
            nunca coordenadas. */}
        <LiveDebug />

        {busy || reason === null || reason === 'initial' ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.loadingText}>{liveText('locationSearching')}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.reason}>{reasonText(reason)}</Text>
            {reason === 'denied' || reason === 'insecure' ? (
              <Text style={styles.hint}>{liveText('unblockHint')}</Text>
            ) : null}

            <View style={styles.actions}>
              <Button label={liveText('locationRetry')} onPress={run} disabled={busy} fullWidth />
              {canOpenSettings ? (
                <Button
                  label={liveText('locationSettings')}
                  variant="outline"
                  fullWidth
                  onPress={() => void Linking.openSettings()}
                />
              ) : null}
              <Button label={liveText('locationLogout')} variant="ghost" fullWidth onPress={onLogout} />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function reasonText(reason: ZonePromptCause | null): string {
  switch (reason) {
    case 'denied':
      return liveText('causeDenied');
    case 'unavailable':
      return liveText('causeUnavailable');
    case 'timeout':
      return liveText('causeTimeout');
    case 'unsupported':
      return liveText('locationUnsupported');
    case 'insecure':
      return liveText('locationInsecure');
    default:
      return liveText('locationLead');
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space[4],
    backgroundColor: colors.bg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    gap: space[2],
    padding: space[4],
    borderRadius: radii[2],
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  wordmark: {
    width: 140,
    height: 52,
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[4],
    color: colors.text,
    textAlign: 'center',
    marginTop: space[1],
  },
  lead: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    lineHeight: fontSize[1] * 1.5,
    color: colors.muted,
    textAlign: 'center',
  },
  required: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[0],
    color: colors.accent,
    textAlign: 'center',
  },
  loading: {
    alignItems: 'center',
    gap: space[1],
    paddingVertical: space[3],
  },
  loadingText: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    color: colors.muted,
  },
  reason: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    color: colors.text,
    textAlign: 'center',
  },
  hint: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    color: colors.muted,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: space[1],
    marginTop: space[2],
  },
});
