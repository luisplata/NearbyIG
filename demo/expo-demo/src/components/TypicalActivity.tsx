import { StyleSheet, Text, View } from 'react-native';

import { discoveryText } from '../screens/discoveryCopy';
import { bandLabelKey, typicalActivityFor } from '../screens/typicalActivity';
import { colors, radii, space, text } from '../theme/theme';

/**
 * Bloque compacto de "actividad típica" bajo el mensaje del vacío.
 *
 * No es presencia: describe qué suele pasar en la zona a esta franja, con el
 * rótulo y la nota que lo aclaran. Se monta sólo en `emptyDensity` y
 * `emptyOffline`; en `emptyList` el vacío lo causa un filtro y el CTA es
 * limpiarlo, así que un dato de contexto ahí sería ruido.
 *
 * La hora es inyectable para poder testear/forzar una franja; por defecto toma
 * el reloj local del device.
 */
export function TypicalActivity({
  zoneKey,
  hour,
}: {
  zoneKey: string | null;
  /** 0–23; por defecto la hora local. */
  hour?: number;
}) {
  const currentHour = hour ?? new Date().getHours();
  const activity = typicalActivityFor(zoneKey, currentHour);

  return (
    <View style={styles.block}>
      <View style={styles.heading}>
        <Text style={[text.label, styles.title]}>{discoveryText('typicalTitle')}</Text>
        <Text style={[text.small, styles.band]}>
          {discoveryText(bandLabelKey(activity.band))}
        </Text>
      </View>
      {activity.items.map((key) => (
        <Text key={key} style={[text.small, styles.item]}>
          {`• ${discoveryText(key)}`}
        </Text>
      ))}
      <Text style={[text.small, styles.note]}>{discoveryText('typicalNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    marginTop: space[2],
    marginBottom: space[3],
    padding: space[2],
    gap: 2,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii[4],
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space[1],
  },
  title: {
    flex: 1,
  },
  band: {
    color: colors.accent,
  },
  item: {
    color: colors.text,
  },
  note: {
    marginTop: 2,
    opacity: 0.8,
  },
});
