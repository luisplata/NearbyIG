import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { settingsText } from '../i18n/settingsCopy';
import { fixtures } from '../generated/fixtures';
import { toSelfView } from '../live/adapter';
import { useLive } from '../live/LiveProvider';
import { liveText } from '../live/liveCopy';
import { prefsText } from '../live/prefsCopy';
import { pickPhotoBase64 } from '../live/photoPicker';
import { safetyText } from '../live/safetyCopy';
import { useGhost } from '../live/useGhost';
import { useDemo } from '../state/DemoProvider';
import { usePreferences } from '../state/PreferencesProvider';
import { colors, fontFamily, fontSize, radii, space, text } from '../theme/theme';

import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon, type IconName } from '../components/Icon';
import { IntentionChips } from '../components/IntentionChips';
import { LanguagePicker } from '../components/LanguagePicker';
import { OnboardingScreen } from '../components/OnboardingScreen';
import { PressableRow } from '../components/PressableRow';
import { ToggleRow } from '../components/ToggleRow';

/**
 * Ajustes del perfil propio: intención, Instagram simulado (3 estados),
 * fantasma/pausa, entradas a privacidad/bloqueados/acerca de, preferencias
 * persistentes y reset (F-1, F-7, F-8, F-12).
 *
 * **El perfil es el de la sesión, no el del dataset.** Con API, el encabezado
 * muestra `GET /me` (o la fila del catálogo con el mismo `profileId` si esa
 * operation todavía no existe) y una nota aclara el fallback. Sin API se ve el
 * `self` del build, que es lo que la demo siempre mostró.
 *
 * **Preferencias.** Radio y filtros se guardan solos (los persiste
 * `PreferencesProvider`); "Restablecer preferencias" los vuelve a fábrica sin
 * tocar la zona ni la sesión. "Reiniciar demo" sigue siendo el reset completo
 * del guion.
 */
export function SettingsScreen() {
  const { state, dispatch } = useDemo();
  const live = useLive();
  const prefs = usePreferences();
  const ghost = useGhost();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const liveMode = state.source === 'live' && live.enabled && live.state.session !== null;
  const isAccount =
    live.state.session !== null &&
    live.state.session.demoSlot === null &&
    live.state.session.sourceType === 'human';
  const selfView = state.source === 'live' ? toSelfView(live.state.self) : null;
  const self = fixtures.self;
  const nickname = selfView?.nickname ?? self.nickname;
  const photoId = selfView?.photoId ?? self.photoId;
  const statusKey = selfView !== null && selfView.statusKey !== '' ? selfView.statusKey : self.statusKey;
  const handle =
    selfView !== null && selfView.instagramHandle !== ''
      ? selfView.instagramHandle
      : self.instagramHandle;
  const intention = selfView?.intention ?? state.selfIntention;

  /**
   * Reset **propio**: cierra esta sesión y borra lo privado propio en el
   * backend. No es el reset global (`/demo/reset`, que borra toda la demo) y no
   * toca el catálogo. Al volver, el controlador deja el sheet de zona abierto.
   */
  const resetSelf = async (): Promise<void> => {
    setResetBusy(true);
    setResetError(null);
    const result = await live.resetSelf();
    setResetBusy(false);
    if (!result.ok) {
      setResetError(result.code);
      return;
    }
    setConfirmReset(false);
    // La sesión ya no existe: el fantasma local y el overlay tampoco.
    if (state.ghost) {
      dispatch({ type: 'TOGGLE_GHOST' });
    }
    dispatch({ type: 'CLOSE_OVERLAY' });
  };

  const saveProfile = (patch: Parameters<typeof live.updateMe>[0]): void => {
    setAccountBusy(true);
    setAccountError(null);
    void live.updateMe(patch).then((result) => {
      setAccountBusy(false);
      if (result.ok) {
        setEditing(false);
        return;
      }
      setAccountError(
        result.code === 'VALIDATION_FAILED'
          ? prefsText('errorValidation')
          : prefsText('errorProfileSave'),
      );
    });
  };

  const deleteAccount = (): void => {
    setAccountBusy(true);
    setAccountError(null);
    void live.deleteAccount().then((result) => {
      setAccountBusy(false);
      if (!result.ok) {
        setAccountError(prefsText('errorAccountDelete'));
        return;
      }
      setConfirmDelete(false);
      dispatch({ type: 'CLOSE_OVERLAY' });
    });
  };

  const changePhoto = async (): Promise<void> => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const data = await pickPhotoBase64();
      if (data === null) return;
      const result = await live.uploadPhoto(data);
      if (!result.ok) setPhotoError(prefsText('photoUploadFailed'));
    } catch {
      setPhotoError(prefsText('photoPickFailed'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const logout = (): void => {
    setAccountBusy(true);
    void live.logout().finally(() => {
      setAccountBusy(false);
      dispatch({ type: 'CLOSE_OVERLAY' });
    });
  };

  if (editing && selfView !== null) {
    return (
      <OnboardingScreen
        mode="edit"
        initial={{
          nickname: selfView.nickname,
          statusText: selfView.statusText,
          bioText: selfView.bioText,
          gender: selfView.gender,
          seeks: [...selfView.seeks],
          offers: [...selfView.offers],
          instagramHandle: selfView.instagramHandle,
        }}
        busy={accountBusy}
        error={accountError}
        onCancel={() => {
          setEditing(false);
          setAccountError(null);
        }}
        onSubmit={saveProfile}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.profileRow}>
        <Avatar photoId={photoId} photoUrl={selfView?.photoUrl} size={64} renderState="clear" />
        <View style={styles.profileText}>
          <Text style={text.title}>{nickname}</Text>
          <Text style={[text.small, { color: colors.muted }]}>
            {selfView?.statusText ?? fmt(statusKey)}
          </Text>
          <View style={styles.selfChip}>
            <Chip label={fmt(`intention.${intention}`)} icon="offer" />
            {selfView === null ? null : <Chip label={prefsText('selfLive')} />}
          </View>
        </View>
      </View>

      {isAccount ? (
        <>
          <Button
            label={prefsText('onboardingEditTitle')}
            variant="outline"
            fullWidth
            onPress={() => {
              setAccountError(null);
              setEditing(true);
            }}
          />
          <Button
            label={photoBusy ? prefsText('photoUploading') : prefsText('changePhoto')}
            variant="outline"
            fullWidth
            disabled={photoBusy}
            onPress={() => void changePhoto()}
          />
          {photoError === null ? null : (
            <Text style={[text.small, styles.error]}>{photoError}</Text>
          )}
        </>
      ) : null}

      {state.source === 'live' && live.state.selfSource !== 'me' ? (
        <Text style={[text.small, styles.fallbackNote]}>
          {live.state.selfSource === 'catalog' ? prefsText('selfFallback') : prefsText('selfGuest')}
        </Text>
      ) : null}

      <Text style={[text.small, styles.sectionLabel]}>{fmt('profile.intentions')}</Text>
      <IntentionChips
        selected={[state.selfIntention]}
        onTap={(next) => dispatch({ type: 'SET_SELF_INTENTION', intention: next })}
      />

      <View style={styles.divider} />

      <Text style={[text.bodyLarge, { fontFamily: fontFamily.semibold }]}>
        {fmt('settings.instagram')}
      </Text>
      <View style={styles.handleRow}>
        <Icon name="person" size={16} color={colors.muted} />
        <Text style={[text.body, { fontSize: fontSize[1] }]}>{handle}</Text>
      </View>
      <Text style={[text.small, styles.sectionLabel]}>{fmt('settings.verification')}</Text>
      <View style={styles.verificationRow}>
        <Chip
          label={fmt(`ig.state.${state.verification}`)}
          icon={state.verification === 'verified' ? 'verified' : 'help'}
        />
        <Button
          label={fmt('ig.cycleHint')}
          variant="outline"
          onPress={() => dispatch({ type: 'SET_VERIFICATION' })}
        />
      </View>
      <Text style={[text.small, styles.disclaimer]}>{fmt('ig.simDisclaimer')}</Text>

      <View style={styles.divider} />

      <ToggleRow
        label={fmt('settings.ghost')}
        value={ghost.visible}
        disabled={ghost.disabled}
        toneColor={colors.online}
        offToneColor={colors.danger}
        subtitle={
          ghost.visible
            ? ghost.banner === 'live'
              ? safetyText('ghostLiveOff')
              : fmt('settings.visibleOn')
            : ghost.banner === 'live'
              ? safetyText('ghostLiveOn')
              : fmt('settings.ghostOn')
        }
        onChange={ghost.toggle}
      />
      {ghost.error === null ? null : (
        <Text style={[text.small, styles.error]}>
          {safetyText('ghostError', { code: ghost.error })}
        </Text>
      )}

      {/* Sonidos: apagado, el motor no crea `AudioContext` ni toca el player. */}
      <ToggleRow
        label={prefsText('soundsLabel')}
        value={prefs.soundEnabled}
        subtitle={prefsText('soundsHint')}
        onChange={prefs.setSoundEnabled}
      />

      <Text style={[text.small, styles.sectionLabel]}>{settingsText('languageTitle')}</Text>
      <LanguagePicker />
      <Text style={[text.small, styles.resetHint]}>{settingsText('languageHint')}</Text>

      <EntryRow
        icon="lock"
        label={fmt('settings.privacy')}
        onPress={() => dispatch({ type: 'OPEN_OVERLAY', overlay: 'privacy' })}
      />
      <EntryRow
        icon="block"
        label={fmt('settings.blocked')}
        onPress={() => dispatch({ type: 'OPEN_OVERLAY', overlay: 'blocked' })}
      />
      <EntryRow
        icon="info"
        label={fmt('settings.about')}
        onPress={() => dispatch({ type: 'OPEN_OVERLAY', overlay: 'about' })}
      />

      <View style={styles.reset}>
        <Button label={prefsText('reset')} variant="outline" fullWidth onPress={prefs.reset} />
        <Text style={[text.small, styles.resetHint]}>{prefsText('resetHint')}</Text>
      </View>

      {liveMode ? (
        <View style={styles.reset}>
          {confirmReset ? (
            <>
              <Text style={[text.small, styles.resetHint]}>{safetyText('resetSelfConfirm')}</Text>
              <View style={styles.confirmRow}>
                <View style={styles.action}>
                  <Button
                    label={fmt('common.confirm')}
                    variant="danger"
                    fullWidth
                    disabled={resetBusy}
                    onPress={() => void resetSelf()}
                  />
                </View>
                <View style={styles.action}>
                  <Button
                    label={liveText('cancel')}
                    variant="outline"
                    fullWidth
                    disabled={resetBusy}
                    onPress={() => {
                      setConfirmReset(false);
                      setResetError(null);
                    }}
                  />
                </View>
              </View>
            </>
          ) : (
            <Button
              label={safetyText('resetSelf')}
              variant="outline"
              fullWidth
              onPress={() => setConfirmReset(true)}
            />
          )}
          <Text style={[text.small, styles.resetHint]}>{safetyText('resetSelfHint')}</Text>
          {resetError === null ? null : (
            <Text style={[text.small, styles.error]}>
              {safetyText('resetSelfError', { code: resetError })}
            </Text>
          )}
        </View>
      ) : null}

      {isAccount ? (
        <View style={styles.reset}>
          <Text style={[text.small, styles.resetHint]}>{prefsText('accountRealNote')}</Text>
          <Button
            label={prefsText('logout')}
            variant="outline"
            fullWidth
            disabled={accountBusy}
            onPress={logout}
          />
          {confirmDelete ? (
            <>
              <Text style={[text.small, styles.resetHint]}>
                {prefsText('deleteConfirm')}
              </Text>
              <View style={styles.confirmRow}>
                <View style={styles.action}>
                  <Button
                    label={prefsText('delete')}
                    variant="danger"
                    fullWidth
                    disabled={accountBusy}
                    onPress={deleteAccount}
                  />
                </View>
                <View style={styles.action}>
                  <Button
                    label={liveText('cancel')}
                    variant="outline"
                    fullWidth
                    disabled={accountBusy}
                    onPress={() => setConfirmDelete(false)}
                  />
                </View>
              </View>
            </>
          ) : (
            <Button
              label={prefsText('deleteAccount')}
              variant="danger"
              fullWidth
              disabled={accountBusy}
              onPress={() => setConfirmDelete(true)}
            />
          )}
          {accountError === null ? null : (
            <Text style={[text.small, styles.error]}>{accountError}</Text>
          )}
        </View>
      ) : null}

      <View style={styles.reset}>
        <Button
          label={fmt('settings.reset')}
          fullWidth
          onPress={() => dispatch({ type: 'RESET' })}
        />
        <Text style={[text.small, styles.resetHint]}>{fmt('settings.resetHint')}</Text>
      </View>
    </ScrollView>
  );
}

function EntryRow({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <PressableRow accessibilityLabel={label} onPress={onPress} style={styles.entry}>
      <Icon name={icon} size={18} color={colors.muted} />
      <Text style={[text.body, styles.entryLabel]}>{label}</Text>
      <Icon name="chevronRight" size={18} color={colors.muted} />
    </PressableRow>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: space[3],
    gap: space[1],
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  profileText: {
    flex: 1,
    gap: 2,
  },
  selfChip: {
    marginTop: 4,
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: fontSize[0],
    marginTop: space[1],
    marginBottom: 4,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: space[2],
  },
  handleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  verificationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[1],
  },
  disclaimer: {
    color: colors.accent,
    marginTop: space[1],
  },
  fallbackNote: {
    color: colors.accent,
    marginTop: space[1],
  },
  entry: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    borderRadius: radii[0],
    paddingVertical: space[1],
  },
  entryLabel: {
    flex: 1,
    fontSize: fontSize[1],
  },
  reset: {
    marginTop: space[2],
    gap: 6,
  },
  resetHint: {
    color: colors.muted,
  },
  error: {
    color: colors.danger,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: space[1],
  },
  action: {
    flex: 1,
  },
});
