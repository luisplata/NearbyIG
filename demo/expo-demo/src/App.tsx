import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DemoFrame } from './components/DemoFrame';
import { FilterSheet } from './components/FilterSheet';
import { CountBadge, IconButton } from './components/IconButton';
import { GhostBanner } from './components/GhostBanner';
import { GoogleAuthScreen } from './components/GoogleAuthScreen';
import { LocationGate } from './components/LocationGate';
import { OnboardingScreen } from './components/OnboardingScreen';
import { LiveBar } from './components/LiveBar';
import { MatchOverlay } from './components/MatchOverlay';
import { Overlay, SheetLayer } from './components/Overlay';
import { SimSheet } from './components/SimSheet';
import { ToastHost } from './components/ToastHost';
import { VisibilitySwitch } from './components/VisibilitySwitch';
import { ZoneSheet } from './components/ZoneSheet';
import { fmt, fmtPlural } from './generated/copy';
import { I18nProvider, useI18nReady } from './i18n/I18nProvider';
import { useLocale } from './i18n/useLocale';
import { chatText } from './live/chatCopy';
import { liveText } from './live/liveCopy';
import { LiveProvider, useLive } from './live/LiveProvider';
import { prefsText } from './live/prefsCopy';
import { safetyText } from './live/safetyCopy';
import { useGhost } from './live/useGhost';
import {
  nextBackAction,
  topSheet,
  type BackAction,
  type BackState,
} from './navigation/backAction';
import { AboutScreen } from './screens/AboutScreen';
import { BlockedScreen } from './screens/BlockedScreen';
import { ChatHubScreen } from './screens/ChatHubScreen';
import { ChatScreen } from './screens/ChatScreen';
import { DiscoveryScreen } from './screens/DiscoveryScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SafetyScreen } from './screens/SafetyScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { getSoundEngine, installGestureUnlock } from './sound/engine';
import { useSoundBlocked, useSoundEffects } from './sound/useSound';
import { DemoStoreProvider, useDemo } from './state/DemoProvider';
import { PreferencesProvider } from './state/PreferencesProvider';
import { bellBadgeCount, profileById } from './state/selectors';
import { createDemoStore } from './state/store';
import type { DemoOverlay } from './state/types';
import type { ProfileUpdate } from './live/api';
import { colors, fontFamily, fontSize, space, text } from './theme/theme';

/**
 * Raíz de la demo Expo. Carga Inter local con `expo-font` (sin CDN) y no
 * renderiza hasta tener la fuente (evita FOUT) **y** el idioma hidratado
 * (`I18nProvider`): pintar ES y corregir a EN sería un parpadeo.
 *
 * El `lang` del documento lo sincroniza el provider con el locale activo. El
 * HTML exportado sigue saliendo con `es` (`web.lang` + `public/index.html`,
 * E-5 / F-13) porque no corre JS.
 */
export default function App() {
  const [fontsLoaded] = useFonts({
    'Inter-Regular': require('../assets/fonts/Inter-Regular.ttf'),
    'Inter-SemiBold': require('../assets/fonts/Inter-SemiBold.ttf'),
  });
  const store = useMemo(() => createDemoStore(), []);

  /**
   * Desbloqueo de audio: el navegador sólo deja sonar después de un gesto. El
   * primer `pointerdown`/`keydown` reanuda el contexto y los listeners se
   * remueven (no queda un handler pegado a cada toque de la demo).
   */
  useEffect(() => installGestureUnlock(), []);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      {/*
        La barra de estado se declara una sola vez, en la raíz: el fondo es
        #09090B en toda la app, así que los glifos tienen que ser claros. Un
        `StatusBar` por pantalla sería tres copias que se pisan al abrir un sheet.
      */}
      <StatusBar style="light" />
      <I18nProvider>
        <AppContent store={store} />
      </I18nProvider>
    </SafeAreaProvider>
  );
}

/**
 * Gate de hidratación: no monta la app hasta que el idioma resolvió. El
 * `LiveProvider` también espera, así no dispara requests con el locale viejo.
 */
function AppContent({ store }: { store: ReturnType<typeof createDemoStore> }) {
  const ready = useI18nReady();
  if (!ready) return null;

  return (
    <DemoStoreProvider store={store}>
      <PreferencesProvider>
        <LiveProvider store={store}>
          <DemoShell />
        </LiveProvider>
      </PreferencesProvider>
    </DemoStoreProvider>
  );
}

/**
 * Chrome de la demo: header persistente con marca y slogan, switch de
 * visibilidad y campana; banner de pausa; y capas absolutas para overlays,
 * match y toasts. Cero router.
 */
function DemoShell() {
  // El locale se consume en la raíz de las pantallas: el re-render baja por
  // composición y conserva el estado de cada pantalla (no hay React.memo).
  useLocale();
  const { state, dispatch } = useDemo();
  const live = useLive();
  const [simOpen, setSimOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const overlayProfile = profileById(state.profileId, state.catalog);
  const celebration = profileById(state.matchCelebration, state.catalog);
  /** Con un match real abierto el título sale del peer del chat, no del catálogo. */
  const overlayName = live.state.chat?.peer?.nickname ?? overlayProfile?.nickname;
  const ghost = useGhost();
  const soundBlocked = useSoundBlocked();
  const zonePrompt = live.state.zonePrompt;
  // Pings, matches y mensajes del dataset del build suenan por acá; en live los
  // dispara el stream desde el provider.
  useSoundEffects();
  /**
   * Campana: `unreadCount` de `/notifications` en live. En dataset sigue siendo
   * el guion (notificaciones sin leer), que es el comportamiento de siempre.
   */
  const bell = bellBadgeCount(state, live.unreadCount);

  const closeSheet = (): void => setSimOpen(false);
  const openSheet = (): void => setSimOpen(true);

  /**
   * Efectos de un paso de back. El botón "volver" del header y el gesto del
   * sistema pasan por la misma función: si divergen, el usuario aprende dos
   * comportamientos para el mismo botón.
   */
  const runBack = (action: BackAction): void => {
    switch (action.type) {
      case 'close-sheet':
        if (action.sheet === 'sim') setSimOpen(false);
        else live.dismissZoneSheet();
        return;
      case 'open-overlay':
        /**
         * Volver desde una conversación cae en el **Chat**, no en descubrimiento:
         * es la pantalla desde la que se abrió. Además cierra el chat real, así
         * el próximo match del guion no muestra la conversación del server.
         */
        if (action.overlay === 'pings') {
          live.closeChat();
          dispatch({ type: 'OPEN_OVERLAY', overlay: 'pings' });
          return;
        }
        dispatch({ type: 'OPEN_OVERLAY', overlay: 'profile', profileId: state.profileId });
        return;
      case 'close-overlay':
        dispatch({ type: 'CLOSE_OVERLAY' });
        return;
      case 'exit':
        return;
    }
  };

  /**
   * Back del sistema (Android). Se suscribe **una vez** y el estado entra por
   * ref: re-suscribir con dependencias deja una ventana sin handler justo al
   * abrir o cerrar un sheet, y agrega un add/remove por cada toque.
   *
   * En web no se registra: `react-native-web` no lo soporta y su `addEventListener`
   * imprime un `console.error` en la consola del sitio publicado.
   */
  const backRef = useRef<BackState>({
    sheet: null,
    match: false,
    overlay: null,
    hasProfile: false,
  });
  backRef.current = {
    sheet: topSheet({ sim: simOpen, zone: zonePrompt !== null }),
    // La celebración no es `state.overlay`: se modela aparte porque tapa la vista.
    match: state.matchCelebration !== null,
    overlay: state.overlay,
    hasProfile: state.profileId !== null,
  };
  const runBackRef = useRef(runBack);
  runBackRef.current = runBack;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const action = nextBackAction(backRef.current);
      // En la raíz no se intercepta: `false` deja que Android cierre la app.
      if (action.type === 'exit') return false;
      runBackRef.current(action);
      return true;
    });
    return () => subscription.remove();
  }, []);

  /**
   * El `onBack` del header: mismo paso, sin sheet porque se pulsa desde el overlay.
   * `match: false` a propósito: el botón vive dentro del `Overlay`, y la
   * celebración (si la hay) está encima suyo, no debajo. Que el header cierre la
   * celebración cambiaría un comportamiento ya verificado en el device.
   */
  const onBack = (): void =>
    runBack(
      nextBackAction({
        sheet: null,
        match: false,
        overlay: state.overlay,
        hasProfile: state.profileId !== null,
      }),
    );

  /**
   * Abrir el centro de notificaciones limpia el badge (F-6): navega y después
   * marca todo leído con la acción explícita que también reproduce el golden.
   */
  const openNotifications = (): void => {
    dispatch({ type: 'OPEN_OVERLAY', overlay: 'notifications' });
    dispatch({ type: 'MARK_NOTIFICATIONS_READ' });
    // El dataset se marca solo al abrir (F-6); el live no: sus avisos los apaga
    // el usuario con "Marcar todas como leídas". La pantalla pide su foto fresca.
  };

  const handleGoogleCredential = (credential: string): void => {
    setAuthBusy(true);
    setAuthError(null);
    void live.loginWithGoogle(credential).then((result) => {
      setAuthBusy(false);
      if (!result.ok) setAuthError(authErrorText(result.code));
    });
  };

  const handleOnboarding = (patch: ProfileUpdate): void => {
    setOnboardingBusy(true);
    setOnboardingError(null);
    void live.updateMe(patch).then((result) => {
      setOnboardingBusy(false);
      if (!result.ok) setOnboardingError(onboardingErrorText(result.code));
    });
  };

  /**
   * Login: la pantalla de Google y, encima, el selector de zona.
   *
   * El botón demo no puede abrir sesión sin zona (`start()` queda en
   * `needs-zone`), y sin sesión esta rama volvía a pintar el login: el sheet de
   * zona vivía sólo en el árbol de la app, que acá es inalcanzable. Un navegador
   * con la zona ya guardada no lo notaba; uno limpio veía un botón muerto.
   */
  if (live.authRequired && live.state.session === null) {
    return (
      <DemoFrame>
        <GoogleAuthScreen
          clientId={live.googleClientId}
          busy={authBusy}
          error={authError}
          onCredential={handleGoogleCredential}
          onDemo={() => void live.enable()}
        />
        {live.state.zonePrompt === null ? null : (
          <SheetLayer onClose={live.dismissZoneSheet}>
            <ZoneSheet cause={live.state.zonePrompt} />
          </SheetLayer>
        )}
      </DemoFrame>
    );
  }

  const session = live.state.session;
  const isAccount =
    session !== null && session.demoSlot === null && session.sourceType === 'human';
  if (isAccount && live.state.location !== 'gps') {
    return (
      <DemoFrame>
        <LocationGate
          reason={live.state.zonePrompt}
          onRequest={live.requestLocation}
          onLogout={() => void live.logout()}
        />
      </DemoFrame>
    );
  }

  if (live.state.session?.onboardingRequired === true) {
    return (
      <DemoFrame>
        <OnboardingScreen
          initial={{
            nickname: live.state.self?.nickname ?? '',
            seeks: ['coffee'],
            offers: ['design'],
          }}
          busy={onboardingBusy}
          error={onboardingError}
          onSubmit={handleOnboarding}
        />
      </DemoFrame>
    );
  }

  return (
    <View style={styles.root}>
      <DemoFrame>
        <View style={styles.frame}>
          <View style={styles.header}>
            <Image
              source={require('../assets/brand/icon-192.png')}
              style={styles.brandIcon}
              accessible={false}
            />
            <View style={styles.brandColumn}>
              <Image
                source={require('../assets/brand/wordmark.png')}
                style={styles.wordmark}
                resizeMode="contain"
                accessible
                accessibilityRole="image"
                accessibilityLabel={fmt('about.brand')}
              />
              <Text numberOfLines={1} style={styles.slogan}>
                {fmt('about.club')}
              </Text>
            </View>
            <VisibilitySwitch
              visible={ghost.visible}
              disabled={ghost.disabled}
              onToggle={ghost.toggle}
            />
            <View>
              <IconButton
                icon="bellOutline"
                label={
                  bell > 0
                    ? fmtPlural('a11y.notificationsBadge', bell)
                    : fmt('nav.notifications')
                }
                onPress={() => openNotifications()}
              />
              <CountBadge
                count={bell}
                label={fmtPlural('a11y.notificationsBadge', bell)}
              />
            </View>
          </View>

          {ghost.banner === null ? null : (
            <GhostBanner
              onDisable={ghost.toggle}
              message={
                ghost.banner === 'live'
                  ? safetyText('ghostLiveOn')
                  : fmt('settings.ghostOn')
              }
            />
          )}
          {ghost.error === null ? null : (
            <Text style={[text.small, styles.ghostError]}>
              {safetyText('ghostError', { code: ghost.error })}
            </Text>
          )}

          <LiveBar />

          {/* Aviso discreto y una sola vez: un toque desbloquea el audio. */}
          {soundBlocked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLiveRegion="polite"
              accessibilityLabel={prefsText('soundsBlocked')}
              onPress={() => void getSoundEngine().unlock()}
              style={styles.soundHintRow}
            >
              <Text style={[text.small, styles.soundHint]}>{prefsText('soundsBlocked')}</Text>
            </Pressable>
          ) : null}

          <View style={styles.stack}>
            <DiscoveryScreen />

            {state.overlay === null ? null : (
              <Overlay
                title={overlayTitle(state.overlay, overlayName)}
                full={state.overlay === 'chat'}
                onBack={onBack}
              >
                <OverlayBody overlay={state.overlay} onOpenSim={openSheet} />
              </Overlay>
            )}

            {celebration === null ? null : (
              <MatchOverlay
                profile={celebration}
                onOpenChat={() => {
                  // El match del guion no es un match del server: se cierra el chat
                  // real para que la pantalla muestre la conversación del dataset.
                  live.closeChat();
                  dispatch({ type: 'OPEN_CHAT', profileId: celebration.id });
                }}
                onDismiss={() => dispatch({ type: 'CLOSE_OVERLAY' })}
              />
            )}

            {state.toast === null ? null : (
              <ToastHost toast={state.toast} onDismiss={() => dispatch({ type: 'DISMISS_TOAST' })} />
            )}

            {simOpen ? (
              <SheetLayer onClose={closeSheet}>
                <SimSheet onClose={closeSheet} />
              </SheetLayer>
            ) : null}

            {zonePrompt === null ? null : (
              <SheetLayer onClose={live.dismissZoneSheet}>
                <ZoneSheet cause={zonePrompt} />
              </SheetLayer>
            )}
          </View>
        </View>
      </DemoFrame>
    </View>
  );
}

function overlayTitle(overlay: DemoOverlay, nickname: string | undefined): string {
  switch (overlay) {
    case 'profile':
    case 'safety':
      return nickname ?? fmt('nav.profile');
    case 'chat':
      return nickname ?? fmt('chat.placeholder');
    case 'pings':
      // El overlay sigue llamándose `pings` en el reducer; la pantalla es Chat.
      return chatText('title');
    case 'notifications':
      return fmt('notif.title');
    case 'filters':
      return fmt('filters.title');
    case 'settings':
      return fmt('settings.title');
    case 'about':
      return fmt('about.title');
    case 'blocked':
      return fmt('safety.blockedListTitle');
    case 'privacy':
      return fmt('privacy.title');
  }
}

function OverlayBody({
  overlay,
  onOpenSim,
}: {
  overlay: DemoOverlay;
  onOpenSim: () => void;
}) {
  switch (overlay) {
    case 'profile':
      return <ProfileScreen />;
    case 'chat':
      return <ChatScreen />;
    case 'pings':
      return <ChatHubScreen />;
    case 'notifications':
      return <NotificationsScreen />;
    case 'filters':
      return <FilterSheet />;
    case 'settings':
      return <SettingsScreen />;
    case 'about':
      return <AboutScreen onOpenSim={onOpenSim} />;
    case 'safety':
      return <SafetyScreen />;
    case 'blocked':
      return <BlockedScreen />;
    case 'privacy':
      return <PrivacyScreen />;
  }
}

function authErrorText(code: string | null): string {
  if (code === 'NOT_IMPLEMENTED') return liveText('errorAuthNotConfigured');
  if (code === 'UNAUTHENTICATED') return liveText('errorAuthInvalid');
  if (code === 'REGION_UNAVAILABLE') return liveText('errorRegionUnavailable');
  return liveText('errorSessionOpen');
}

function onboardingErrorText(code: string | null): string {
  if (code === 'VALIDATION_FAILED') return liveText('errorValidation');
  if (code === 'PROFILE_NOT_FOUND') return liveText('errorProfileNotFound');
  if (code === 'UNAUTHENTICATED') return liveText('errorSessionExpired');
  return liveText('errorProfileSave');
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  frame: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    paddingLeft: space[3],
    paddingRight: space[1],
    paddingVertical: space[1],
  },
  brandIcon: {
    width: 24,
    height: 24,
  },
  brandColumn: {
    flex: 1,
    justifyContent: 'center',
    gap: 1,
  },
  wordmark: {
    width: 66,
    height: 24,
    alignSelf: 'flex-start',
  },
  slogan: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[0],
    letterSpacing: 0.4,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  ghostError: {
    color: colors.danger,
    paddingHorizontal: space[2],
    paddingBottom: 4,
  },
  soundHintRow: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  soundHint: {
    color: colors.accent,
  },
  stack: {
    flex: 1,
  },
});
