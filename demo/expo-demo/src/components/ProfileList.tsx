import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { avatarState } from '../state/selectors';
import type { DemoState, UiProfile } from '../state/types';
import { space } from '../theme/theme';

import { ProfileCard } from './ProfileCard';

/**
 * Lista de descubrimiento: ordenada por distancia ascendente (F-2) y con el
 * mismo conjunto filtrado que radar y mapa.
 *
 * **Sin estado vacío propio.** Cuando no hay filas, `DiscoveryScreen` no monta
 * la lista: decide entre el vacío de filtros y el de densidad con
 * `discoveryLayout`, así el CTA "Limpiar filtros" no puede aparecer sin filtros.
 */
export function ProfileList({
  state,
  profiles,
  onOpen,
  onBlock,
  onReport,
  chatFor,
  onOpenChat,
  onScrollTopChange,
  own,
  showOnline,
}: {
  state: DemoState;
  profiles: UiProfile[];
  onOpen: (profile: UiProfile) => void;
  onBlock?: (profile: UiProfile) => void;
  onReport?: (profile: UiProfile) => void;
  /** Match del perfil en la bandeja vigente, o `null`. Sin esto no hay globo. */
  chatFor?: (profile: UiProfile) => { unread: number } | null;
  onOpenChat?: (profile: UiProfile) => void;
  /**
   * Avisa si la lista está arriba de todo. El pull-to-refresh sólo se arma con
   * la lista en el tope: a mitad de scroll, tirar hacia abajo es scrollear.
   */
  onScrollTopChange?: (atTop: boolean) => void;
  /** Tu tarjeta: primera fila del scroll. No cuenta en el total ni se filtra. */
  own?: ReactNode;
  /** Presencia viva (`live.showOnline`). Se delega tal cual a cada tarjeta. */
  showOnline?: boolean;
}) {
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      style={styles.scroll}
      scrollEventThrottle={16}
      onScroll={
        onScrollTopChange === undefined
          ? undefined
          : (event) => onScrollTopChange(event.nativeEvent.contentOffset.y <= 0)
      }
    >
      {own}
      {profiles.map((profile) => (
        <ProfileCard
          key={profile.id}
          profile={profile}
          renderState={avatarState(state, profile.id)}
          onTap={() => onOpen(profile)}
          onBlock={onBlock === undefined ? undefined : () => onBlock(profile)}
          onReport={onReport === undefined ? undefined : () => onReport(profile)}
          chat={chatFor === undefined ? undefined : chatFor(profile)}
          onOpenChat={onOpenChat === undefined ? undefined : () => onOpenChat(profile)}
          showOnline={showOnline}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space[3],
    paddingTop: space[2],
    paddingBottom: space[3],
    gap: space[1],
  },
});
