import { useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { demoEnabled } from '../live/demoFlag';
import { liveText } from '../live/liveCopy';
import { GOOGLE_IDENTITY_SCRIPT } from '../live/googleIdentity';
import { signInWithGoogle } from '../live/googleSignIn';
import { colors, fontFamily, fontSize, radii, space, text } from '../theme/theme';

import { Button } from './Button';

/**
 * Puerta de entrada cuando el build tiene Google Client ID.
 *
 * **Web.** Google Identity Services renderiza su botón en un `View` con
 * `nativeID` (react-native-web lo convierte en `id`). El script se carga una
 * sola vez; el callback recibe el ID token y el provider lo manda al backend.
 *
 * **Nativo.** El botón de GIS no existe: hasta tener el client ID de Android
 * configurado, la pantalla ofrece el modo demo. El flujo nativo se enchufa
 * después con Google Sign-In, sin cambiar esta pantalla.
 */
export function GoogleAuthScreen({
  clientId,
  busy,
  error,
  onCredential,
  onDemo,
}: {
  clientId: string;
  busy: boolean;
  error: string | null;
  onCredential: (credential: string) => void;
  onDemo: () => void;
}) {
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);

  const signInNative = (): void => {
    if (nativeBusy) return;
    setNativeBusy(true);
    setNativeError(null);
    void signInWithGoogle(clientId)
      .then((idToken) => onCredential(idToken))
      .catch(() => setNativeError(liveText('authError')))
      .finally(() => setNativeBusy(false));
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const global = globalThis as {
      google?: {
        accounts?: {
          id?: {
            initialize: (config: Record<string, unknown>) => void;
            renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
          };
        };
      };
    };

    let cancelled = false;
    const init = (): void => {
      if (cancelled) return;
      const gsi = global.google?.accounts?.id;
      const parent = document.getElementById('gsi-button');
      if (gsi === undefined || parent === null) return;
      gsi.initialize({
        client_id: clientId,
        callback: (response: { credential?: unknown }) => {
          if (typeof response.credential === 'string') {
            callbackRef.current(response.credential);
          }
        },
      });
      parent.innerHTML = '';
      gsi.renderButton(parent, {
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: 280,
      });
    };

    if (global.google?.accounts?.id !== undefined) {
      init();
      return;
    }

    const existing = document.getElementById('gsi-client');
    if (existing !== null) {
      existing.addEventListener('load', init);
      return () => existing.removeEventListener('load', init);
    }

    const script = document.createElement('script');
    script.id = 'gsi-client';
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', init);
    document.head.appendChild(script);
    return () => {
      cancelled = true;
      script.removeEventListener('load', init);
    };
  }, [clientId]);

  return (
    <View style={styles.root}>
      <View style={styles.card}>
        <Image
          source={require('../../assets/brand/wordmark.png')}
          style={styles.wordmark}
          resizeMode="contain"
          accessible
          accessibilityLabel={fmt('about.brand')}
        />
        <Text style={styles.tagline}>{fmt('about.club')}</Text>

        <Text style={styles.title}>{liveText('authTitle')}</Text>
        <Text style={styles.subtitle}>{liveText('authSubtitle')}</Text>

        {Platform.OS === 'web' ? (
          <View nativeID="gsi-button" style={styles.gsi} />
        ) : (
          <View style={styles.nativeActions}>
            <Button
              label={nativeBusy ? liveText('authConnecting') : liveText('authContinueGoogle')}
              onPress={signInNative}
              disabled={nativeBusy}
              fullWidth
            />
            {nativeError === null ? null : <Text style={styles.error}>{nativeError}</Text>}
          </View>
        )}

        {busy ? <Text style={styles.busy}>{liveText('authConnecting')}</Text> : null}
        {error === null ? null : <Text style={styles.error}>{error}</Text>}

        {demoEnabled() ? (
          <>
            <View style={styles.divider} />
            <Button label={liveText('authDemo')} variant="outline" fullWidth onPress={onDemo} />
            <Text style={styles.demoHint}>{liveText('authDemoHint')}</Text>
          </>
        ) : null}
      </View>
    </View>
  );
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
    maxWidth: 360,
    alignItems: 'center',
    gap: space[2],
    padding: space[4],
    borderRadius: radii[2],
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  wordmark: {
    width: 150,
    height: 56,
  },
  tagline: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[4],
    color: colors.text,
    marginTop: space[2],
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    lineHeight: fontSize[1] * 1.5,
    textAlign: 'center',
    color: colors.muted,
  },
  gsi: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space[1],
  },
  nativeActions: {
    width: '100%',
    marginTop: space[1],
  },
  busy: {
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[1],
    color: colors.accent,
  },
  error: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    color: colors.danger,
    textAlign: 'center',
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: colors.border,
    marginVertical: space[2],
  },
  demoHint: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    textAlign: 'center',
    color: colors.muted,
  },
});
