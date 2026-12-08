import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { fmt } from '../generated/copy';
import { fixtures } from '../generated/fixtures';
import { liveText } from '../live/liveCopy';
import { useLive } from '../live/LiveProvider';
import { useDemo } from '../state/DemoProvider';
import { colors, space, text } from '../theme/theme';

import { Button } from './Button';
import { Chip } from './Chip';
import { IntentionChips } from './IntentionChips';
import { RadiusControl } from './RadiusControl';
import { ToggleRow } from './ToggleRow';

/**
 * Hoja de filtros: radio + intención + género + verificados + en línea.
 * Todo cambio se refleja de inmediato en radar, mapa y lista (F-3).
 *
 * **"Sólo en línea" sin presencia viva.** El filtro decide sobre
 * `profile.online`, un flag que sólo el backend actualiza en vivo. Fuera de live
 * o sin conexión ese flag es del dataset congelado: dejarlo accionable filtraría
 * por una presencia que no estamos viendo. Queda deshabilitado, con el valor
 * persistido a la vista y el aviso de cuándo vuelve.
 */
export function FilterSheet() {
  const { state, dispatch } = useDemo();
  const live = useLive();
  const selectedIntentions = state.filters.intentions ?? [];
  const onlineDisabled = !live.showOnline;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <RadiusControl
        radiusM={state.filters.radiusM}
        onChanged={(radiusM) => dispatch({ type: 'SET_RADIUS', radiusM })}
      />

      <Text style={[text.small, styles.section]}>{fmt('filters.intention')}</Text>
      <IntentionChips
        selected={selectedIntentions}
        onTap={(intention) => dispatch({ type: 'TOGGLE_FILTER_INTENTION', intention })}
      />

      <Text style={[text.small, styles.section]}>{fmt('filters.gender')}</Text>
      <View style={styles.genderRow}>
        <Chip
          label={fmt('filters.genderAll')}
          selected={state.filters.gender === null}
          onPress={() => dispatch({ type: 'SET_GENDER_FILTER', gender: null })}
        />
        {fixtures.filters.genders.map((gender) => (
          <Chip
            key={gender}
            label={fmt(`gender.${gender}`)}
            selected={state.filters.gender === gender}
            onPress={() => dispatch({ type: 'SET_GENDER_FILTER', gender })}
          />
        ))}
      </View>

      <ToggleRow
        label={fmt('filters.verifiedOnly')}
        value={state.filters.verifiedOnly}
        onChange={() => dispatch({ type: 'TOGGLE_VERIFIED_ONLY' })}
      />
      <ToggleRow
        label={fmt('filters.onlineOnly')}
        value={state.filters.onlineOnly}
        disabled={onlineDisabled}
        subtitle={onlineDisabled ? liveText('onlineOnlyOfflineHint') : undefined}
        onChange={() => {
          // El Switch ya está `disabled`, pero el guard deja la regla en el
          // código: sin presencia viva no se despacha el toggle.
          if (onlineDisabled) {
            return;
          }
          dispatch({ type: 'TOGGLE_ONLINE_ONLY' });
        }}
      />

      <View style={styles.clear}>
        <Button
          label={fmt('filters.clear')}
          variant="outline"
          fullWidth
          onPress={() => dispatch({ type: 'CLEAR_FILTERS' })}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: space[3],
  },
  section: {
    marginTop: space[3],
    marginBottom: 6,
    color: colors.muted,
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space[1],
    marginLeft: -2,
  },
  clear: {
    marginTop: space[2],
  },
});
