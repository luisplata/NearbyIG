import { describe, expect, it } from 'vitest';

import type { SelfView } from '../src/live/adapter';
import { ownCardFor, type FixtureSelf } from '../src/screens/ownCard';

const FIXTURE_SELF: FixtureSelf = {
  nickname: 'Lucho',
  initials: 'LU',
  photoId: 'ph00',
  intention: 'networking',
  seeks: ['app_partner', 'coffee'],
  offers: ['design', 'code'],
  statusKey: 'status.self',
};

const LIVE_SELF: SelfView = {
  profileId: 'acc-1',
  nickname: 'Agustín',
  initials: 'AG',
  photoId: 'ph03',
  photoUrl: 'https://api.nearbyig.tech/media/abc.jpg',
  intention: 'networking',
  seeks: ['coffee'],
  offers: ['design'],
  gender: 'nonbinary',
  instagramHandle: 'agustinscaldini',
  statusKey: 'status.p02',
  statusText: 'Networking profesional',
  verified: true,
  online: true,
  sourceType: 'human',
};

describe('tarjeta propia de la lista', () => {
  it('en fantasma no aparece: el perfil propio sale del descubrimiento', () => {
    expect(
      ownCardFor({ live: true, ghost: true, liveSelf: LIVE_SELF, fixtureSelf: FIXTURE_SELF }),
    ).toBeNull();
    expect(
      ownCardFor({ live: false, ghost: true, liveSelf: null, fixtureSelf: FIXTURE_SELF }),
    ).toBeNull();
  });

  it('en live sin /me todavía no inventa una tarjeta', () => {
    expect(
      ownCardFor({ live: true, ghost: false, liveSelf: null, fixtureSelf: FIXTURE_SELF }),
    ).toBeNull();
  });

  it('en live usa el perfil de la sesión, incluida la foto real', () => {
    expect(
      ownCardFor({ live: true, ghost: false, liveSelf: LIVE_SELF, fixtureSelf: FIXTURE_SELF }),
    ).toEqual({
      nickname: 'Agustín',
      initials: 'AG',
      photoId: 'ph03',
      photoUrl: 'https://api.nearbyig.tech/media/abc.jpg',
      intention: 'networking',
      seeks: ['coffee'],
      offers: ['design'],
      verified: true,
      statusKey: 'status.p02',
      statusText: 'Networking profesional',
    });
  });

  it('en dataset cae al self del catálogo', () => {
    expect(
      ownCardFor({ live: false, ghost: false, liveSelf: null, fixtureSelf: FIXTURE_SELF }),
    ).toEqual({
      nickname: 'Lucho',
      initials: 'LU',
      photoId: 'ph00',
      intention: 'networking',
      seeks: ['app_partner', 'coffee'],
      offers: ['design', 'code'],
      verified: false,
      statusKey: 'status.self',
    });
  });

  it('no arrastra photoUrl vacía ni statusText ausente', () => {
    const card = ownCardFor({
      live: true,
      ghost: false,
      liveSelf: { ...LIVE_SELF, photoUrl: undefined, statusText: undefined },
      fixtureSelf: FIXTURE_SELF,
    });
    expect(card).not.toBeNull();
    expect(card !== null && 'photoUrl' in card).toBe(false);
    expect(card !== null && 'statusText' in card).toBe(false);
  });
});
