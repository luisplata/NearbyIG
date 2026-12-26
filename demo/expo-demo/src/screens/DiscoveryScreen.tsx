import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fmt, fmtPlural } from '../generated/copy';
import { fixtures } from '../generated/fixtures';
import { toSelfView } from '../live/adapter';
import { unreadMatchCount } from '../live/chat';
import { liveText } from '../live/liveCopy';
import { pickPhotoBase64 } from '../live/photoPicker';
import { useLive } from '../live/LiveProvider';
import { matchForPeer } from '../live/matches';
import { mapCenterFor, regionForZone } from '../live/regions';
import { useDemo } from '../state/DemoProvider';
import { formatRadius } from '../state/format';
import { pingsBadgeCount, visibleProfiles } from '../state/selectors';
import type { UiProfile } from '../state/types';
import { colors, fontSize, space, text } from '../theme/theme';

import { BottomNav } from '../components/BottomNav';
import { EmptyState } from '../components/EmptyState';
import { IconButton } from '../components/IconButton';
import { OwnProfileCard } from '../components/OwnProfileCard';
import { ProfileList } from '../components/ProfileList';
import { PullToRefresh } from '../components/PullToRefresh';
import { RadarCaption, RadarMapView } from '../components/RadarMapView';
import { RadiusControl } from '../components/RadiusControl';
import { TypicalActivity } from '../components/TypicalActivity';
import type { NavItem } from '../navigation/navItems';

import { discoveryLayout, showsTypicalActivity } from './discoveryBody';
import { ownCardFor } from './ownCard';
import { discoveryText } from './discoveryCopy';
import { activityZoneFor } from './typicalActivity';

/**
 * Pantalla base: descubrimiento en lista o en la composición radar-sobre-mapa,
 * con radio y filtros compartidos (F-2, F-3). La vista reservada `map` renderiza
 * la misma composición que `radar`.
 */
export function DiscoveryScreen() {
  const { state, dispatch, store } = useDemo();
  const live = useLive();
  const [refreshing, setRefreshing] = useState(false);
  const [listAtTop, setListAtTop] = useState(true);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  /**
   * Presencia viva: la decide el provider (live + sesión + red). Sin ella el
   * flag `online` del catálogo está congelado y el filtro "sólo en línea" no se
   * aplica: filtrar por una presencia que no estamos viendo mentiría. `showOnline`
   * **tiene que estar en las deps**: si cambia y el memo no se recalcula, el punto
   * verde (y la lista filtrada) quedan mintiendo hasta el próximo dispatch.
   */
  const showOnline = live.showOnline;
  const profiles = useMemo(
    () => visibleProfiles(state, { ignoreOnline: !showOnline }),
    [state, showOnline],
  );
  const liveMode = state.source === 'live' && live.enabled && live.state.session !== null;
  /**
   * Geografía del basemap: el punto del GPS manda (vive sólo en memoria), y sin
   * punto el centroide de la zona de la sesión. Nunca una ciudad por defecto:
   * sin zona, `mapCenterFor(null, null)` devuelve el centro de la demo.
   */
  const regionKey = live.state.session?.regionKey ?? regionForZone(live.state.zoneKey);
  const point = live.state.point;
  const center = useMemo(() => mapCenterFor(point, regionKey), [point, regionKey]);
  const filtered =
    state.filters.intentions !== null ||
    state.filters.gender !== null ||
    state.filters.verifiedOnly ||
    state.filters.onlineOnly;

  const onOpen = (profile: UiProfile): void => {
    dispatch({ type: 'OPEN_OVERLAY', overlay: 'profile', profileId: profile.id });
  };

  /**
   * Bloqueo rápido desde la tarjeta. En dataset es la action del guion; en live
   * el server bloquea y la próxima foto de discovery saca la fila. El toast es
   * el mismo host para los dos modos.
   */
  const onBlock = (profile: UiProfile): void => {
    if (!liveMode) {
      dispatch({ type: 'BLOCK_PROFILE', profileId: profile.id });
      return;
    }
    void live.block(profile.id).then((result) => {
      if (result.ok) {
        store.pushToast('safety.blocked');
      }
      // Un fallo deja el `blockError` en el controlador; la tarjeta no se mueve.
    });
  };

  const onReport = (profile: UiProfile): void => {
    dispatch({ type: 'OPEN_OVERLAY', overlay: 'safety', profileId: profile.id });
  };

  /**
   * Chats ya existentes, para que la tarjeta ofrezca el globo. En live la foto es
   * la de `GET /matches`; en dataset, el guion (`state.matches` sin no leídos).
   */
  const chatFor = (profile: UiProfile): { unread: number } | null => {
    if (liveMode) {
      const row = matchForPeer(live.matches, profile.id);
      return row === null ? null : { unread: row.unreadCount };
    }
    return state.matches.includes(profile.id) ? { unread: 0 } : null;
  };

  /** Un toque al globo abre la conversación, sin pasar por Pings → Matches. */
  const onOpenChat = (profile: UiProfile): void => {
    if (!liveMode) {
      dispatch({ type: 'OPEN_CHAT', profileId: profile.id });
      return;
    }
    void live.openChatWithPeer(profile.id).then((result) => {
      if (result.ok) {
        dispatch({ type: 'OPEN_OVERLAY', overlay: 'chat' });
      }
    });
  };

  const onNav = (item: NavItem): void => {
    if (item.kind === 'overlay') {
      dispatch({ type: 'OPEN_OVERLAY', overlay: item.overlay });
      return;
    }
    dispatch({ type: 'SET_VIEW', view: item.view });
  };

  /**
   * Tu tarjeta. En live sale de `GET /me` (el server excluye el perfil propio de
   * `/discovery`); en dataset, del `self` del catálogo. En fantasma no aparece,
   * igual que antes de este cambio.
   */
  const own = useMemo(
    () =>
      ownCardFor({
        live: liveMode,
        ghost: liveMode ? live.state.visibility === 'ghost' : state.ghost,
        liveSelf: liveMode ? toSelfView(live.state.self) : null,
        fixtureSelf: fixtures.self,
      }),
    [liveMode, live.state.visibility, live.state.self, state.ghost],
  );

  const changePhoto = useCallback(async () => {
    if (photoBusy) {
      return;
    }
    setPhotoBusy(true);
    setPhotoFailed(false);
    try {
      const data = await pickPhotoBase64();
      if (data === null) {
        return;
      }
      const result = await live.uploadPhoto(data);
      if (!result.ok) {
        setPhotoFailed(true);
      }
    } catch {
      setPhotoFailed(true);
    } finally {
      setPhotoBusy(false);
    }
  }, [live, photoBusy]);

  /**
   * Tu tarjeta. No es un resultado del radar: sobrevive a los dos vacíos y a la
   * lista llena. Antes vivía sólo en la lista, así que al vencer la presencia de
   * todos se iba con ellos.
   */
  const ownCard =
    own === null ? null : (
      <OwnProfileCard
        model={own}
        onChangePhoto={liveMode ? () => void changePhoto() : undefined}
        photoBusy={photoBusy}
        photoFailed={photoFailed}
      />
    );

  /**
   * El cuarto parámetro es la red del device (`live.offline`), no `!showOnline`:
   * `showOnline` también es false en dataset, donde no hay red que culpar.
   */
  const body = discoveryLayout(state.view, profiles.length, filtered, live.offline);
  /**
   * La actividad típica usa la zona **real** de la presencia, no la demo de la
   * sesión. Sin zona conocida (cuenta fuera del catálogo) no se muestra nada:
   * no se cae a `cdmx`.
   */
  const activityZone = showsTypicalActivity(body)
    ? activityZoneFor(live.state.presenceZoneKey)
    : null;

  /**
   * El gesto y el botón del header comparten este camino: un solo "actualizar".
   * `live.refreshAll` es estable (useCallback en el provider), así que el
   * compilado no rearma el gesto en cada render.
   */
  const onRefresh = useCallback(async () => {
    if (refreshing) {
      return;
    }
    setRefreshing(true);
    try {
      await live.refreshAll();
    } finally {
      setRefreshing(false);
    }
  }, [live.refreshAll, refreshing]);

  // Cambiar de vista reinicia el tope: el radar no scrollea y la lista vuelve
  // a empezar desde arriba.
  useEffect(() => {
    setListAtTop(true);
  }, [body]);

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Text style={[text.heading, styles.title]}>{fmt('discovery.title')}</Text>
        <View style={styles.headerActions}>
          {/* Fallback siempre visible del pull-to-refresh. */}
          <IconButton
            icon="refresh"
            label={liveText('refresh')}
            onPress={() => {
              void onRefresh();
            }}
          />
          <View>
            <IconButton
              icon="tune"
              label={fmt('discovery.filters')}
              onPress={() => dispatch({ type: 'OPEN_OVERLAY', overlay: 'filters' })}
            />
            {filtered ? <View style={styles.filterDot} /> : null}
          </View>
        </View>
      </View>

      <View style={styles.countRow}>
        <Text style={[text.small, styles.count]}>
          {fmtPlural('discovery.count', profiles.length, {
            radius: formatRadius(state.filters.radiusM),
          })}
        </Text>
        {filtered ? (
          <Text style={[text.small, { color: colors.accent }]}>{fmt('discovery.filtersApplied')}</Text>
        ) : null}
      </View>

      <View style={styles.radius}>
        <RadiusControl
          radiusM={state.filters.radiusM}
          showLabel={false}
          onChanged={(radiusM) => dispatch({ type: 'SET_RADIUS', radiusM })}
        />
      </View>

      <View style={styles.body}>
        <PullToRefresh
          onRefresh={onRefresh}
          // El radar no scrollea: ahí el gesto siempre está disponible.
          atTop={body === 'radarMap' ? true : listAtTop}
        >
          {body === 'radarMap' ? (
            <>
              <RadarMapView
                profiles={profiles}
                radiusM={state.filters.radiusM}
                center={center}
                onOpen={onOpen}
              />
              <RadarCaption />
            </>
          ) : (
            <>
              <Text style={[text.small, styles.listHeading]}>{fmt('discovery.listHeading')}</Text>
              {/*
                Tu tarjeta no es un resultado del radar: se dibuja en la lista
                llena y también en los dos vacíos. Antes vivía sólo dentro de
                `ProfileList`, así que cuando vencía la presencia de todos se iba
                con ellos.
              */}
              {body === 'list' ? (
                <ProfileList
                  state={state}
                  profiles={profiles}
                  own={ownCard}
                  onOpen={onOpen}
                  onBlock={onBlock}
                  onReport={onReport}
                  chatFor={chatFor}
                  onOpenChat={onOpenChat}
                  onScrollTopChange={setListAtTop}
                  showOnline={showOnline}
                />
              ) : (
                <>
                  {ownCard}
                  {body === 'emptyList' ? (
                    <EmptyState
                      message={fmt('empty.filters')}
                      actionLabel={fmt('empty.filtersCta')}
                      onAction={() => dispatch({ type: 'CLEAR_FILTERS' })}
                    />
                  ) : (
                    <>
                      {/*
                        Densidad y offline no tienen CTA: el vacío no depende del
                        usuario. Debajo va la actividad típica, rotulada como
                        referencia y no como presencia. En `emptyList` no va: ahí
                        el problema son los filtros y el CTA es limpiarlos.
                      */}
                      <EmptyState
                        message={discoveryText(
                          body === 'emptyOffline' ? 'emptyOffline' : 'emptyDensity',
                        )}
                      />
                      {activityZone === null ? null : (
                        <TypicalActivity zoneKey={activityZone} />
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </PullToRefresh>
      </View>

      <BottomNav
        view={state.view}
        /**
         * El badge del tab Chat cuenta **mensajes sin leer**; los pings
         * pendientes viajan aparte y se dibujan en el segmento Recibidos.
         */
        badges={{
          messages: liveMode ? unreadMatchCount(live.matches) : 0,
          pings: pingsBadgeCount(state, live.pings.pending, 0),
        }}
        onSelect={onNav}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space[3],
    paddingRight: space[1],
  },
  title: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterDot: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space[3],
    gap: space[1],
  },
  count: {
    flex: 1,
  },
  radius: {
    paddingHorizontal: space[3],
    paddingVertical: space[1],
  },
  body: {
    flex: 1,
    paddingHorizontal: space[3],
  },
  listHeading: {
    fontSize: fontSize[0],
    paddingBottom: 4,
  },
});
