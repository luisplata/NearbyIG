import type { Intention, Offer, Seek } from '../generated/fixtures';
import type { SelfView } from '../live/adapter';

/**
 * Modelo de **tu** tarjeta en la lista de descubrimiento.
 *
 * Por qué existe: `GET /discovery` excluye el perfil propio
 * (`backend/src/discovery/discovery.service.ts:230`, `p.profile_id <> $2`), así
 * que la lista nunca muestra al usuario. El pedido es verlo primero, con lo que
 * publica (intención, Busco/Ofrezco) y con acceso a cambiar la foto.
 *
 * Dos fuentes, un modelo: en live sale de `GET /me` (`SelfView`); en dataset,
 * del `self` del catálogo (`fixtures.self`). Si live todavía no tiene `/me`, no
 * se inventa una tarjeta: se devuelve `null`.
 */
export type OwnCardModel = {
  nickname: string;
  initials: string;
  photoId: string;
  photoUrl?: string;
  /** `null` si el backend devolvió una intención fuera del vocabulario. */
  intention: Intention | null;
  seeks: readonly Seek[];
  offers: readonly Offer[];
  verified: boolean;
  statusKey: string;
  statusText?: string;
};

export type FixtureSelf = {
  nickname: string;
  initials: string;
  photoId: string;
  intention: Intention;
  seeks: readonly Seek[];
  offers: readonly Offer[];
  statusKey: string;
};

export function ownCardFor(input: {
  /** Hay sesión live con API: el propio perfil es el de la sesión. */
  live: boolean;
  /** Modo fantasma: el perfil propio sale del descubrimiento (F-8). */
  ghost: boolean;
  liveSelf: SelfView | null;
  fixtureSelf: FixtureSelf;
}): OwnCardModel | null {
  if (input.ghost) {
    return null;
  }
  if (!input.live) {
    const self = input.fixtureSelf;
    return {
      nickname: self.nickname,
      initials: self.initials,
      photoId: self.photoId,
      intention: self.intention,
      seeks: self.seeks,
      offers: self.offers,
      // El `self` del catálogo no trae verificación ni estado de cuenta.
      verified: false,
      statusKey: self.statusKey,
    };
  }
  const self = input.liveSelf;
  if (self === null) {
    return null;
  }
  return {
    nickname: self.nickname,
    initials: self.initials,
    photoId: self.photoId,
    ...(self.photoUrl === undefined ? {} : { photoUrl: self.photoUrl }),
    intention: self.intention,
    seeks: self.seeks,
    offers: self.offers,
    verified: self.verified,
    statusKey: self.statusKey,
    ...(self.statusText === undefined ? {} : { statusText: self.statusText }),
  };
}
