import { StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { prefsText } from '../live/prefsCopy';
import type { OwnCardModel } from '../screens/ownCard';
import { colors, fontFamily, fontSize, radii, space } from '../theme/theme';

import { Avatar } from './Avatar';
import { VerifiedBadge } from './Badges';
import { Button } from './Button';

/**
 * Tu tarjeta, arriba de la lista.
 *
 * La lista de descubrimiento excluye el perfil propio, así que sin esto el
 * usuario no ve lo que él mismo publica: intención, Busco/Ofrezco y foto. Se
 * dibuja como una tarjeta más, con el badge que la distingue y **sin distancia**
 * (medirse a uno mismo no significa nada).
 */
export function OwnProfileCard({
  model,
  onChangePhoto,
  photoBusy = false,
  photoFailed = false,
}: {
  model: OwnCardModel;
  /** Sólo en live: en dataset no hay backend al que subir la foto. */
  onChangePhoto?: () => void;
  photoBusy?: boolean;
  photoFailed?: boolean;
}) {
  const seeks =
    model.seeks.length > 0
      ? model.seeks.map((seek) => fmt(`seek.${seek}`)).join(' · ')
      : model.intention === null
        ? '—'
        : fmt(`intention.${model.intention}`);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Avatar photoId={model.photoId} photoUrl={model.photoUrl} size={52} renderState="clear" />
        <View style={styles.body}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={styles.name}>
              {model.nickname}
            </Text>
            <View style={styles.you}>
              <Text style={styles.youText}>{fmt('profile.you')}</Text>
            </View>
            {model.verified ? <VerifiedBadge /> : null}
          </View>
          <Text numberOfLines={1} style={styles.status}>
            {model.statusText ?? fmt(model.statusKey)}
          </Text>
          <Text numberOfLines={1} style={styles.intentLine}>
            <Text style={styles.intentLabel}>{fmt('profile.seeks')}: </Text>
            {seeks}
          </Text>
          {model.offers.length > 0 ? (
            <Text numberOfLines={1} style={styles.intentLine}>
              <Text style={styles.intentLabel}>{fmt('profile.offers')}: </Text>
              {model.offers.map((offer) => fmt(`offer.${offer}`)).join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>
      {onChangePhoto === undefined ? null : (
        <View style={styles.action}>
          <Button
            label={photoBusy ? prefsText('photoUploading') : prefsText('changePhoto')}
            variant="outline"
            disabled={photoBusy}
            onPress={onChangePhoto}
          />
          {photoFailed ? <Text style={styles.error}>{prefsText('photoUploadFailed')}</Text> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii[1],
    borderWidth: 1,
    borderColor: colors.border,
    padding: space[2],
    gap: space[1],
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  body: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  name: {
    flexShrink: 1,
    fontFamily: fontFamily.semibold,
    fontSize: fontSize[2],
    color: colors.text,
  },
  you: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii[1],
    backgroundColor: colors.accent,
  },
  youText: {
    fontFamily: fontFamily.semibold,
    fontSize: 9,
    color: colors.bg,
    letterSpacing: 0.5,
  },
  status: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    color: colors.muted,
  },
  intentLine: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    color: colors.text,
  },
  intentLabel: {
    fontFamily: fontFamily.semibold,
    color: colors.muted,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  error: {
    flexShrink: 1,
    fontFamily: fontFamily.regular,
    fontSize: fontSize[1],
    color: colors.danger,
  },
});
