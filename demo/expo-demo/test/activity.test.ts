import { describe, expect, it } from 'vitest';

import { discoveryCopy } from '../src/screens/discoveryCopy';
import {
  activityZoneFor,
  bandForHour,
  bandLabelKey,
  typicalActivityFor,
  type ActivityBand,
} from '../src/screens/typicalActivity';

const BANDS: readonly ActivityBand[] = ['morning', 'afternoon', 'evening', 'night'];
const ZONES = ['cdmx', 'bogota'] as const;

describe('bandForHour', () => {
  it('respeta los bordes 6 / 12 / 18 / 23', () => {
    expect(bandForHour(5)).toBe('night');
    expect(bandForHour(6)).toBe('morning');
    expect(bandForHour(11)).toBe('morning');
    expect(bandForHour(12)).toBe('afternoon');
    expect(bandForHour(17)).toBe('afternoon');
    expect(bandForHour(18)).toBe('evening');
    expect(bandForHour(22)).toBe('evening');
    expect(bandForHour(23)).toBe('night');
    expect(bandForHour(0)).toBe('night');
  });
});

describe('activityZoneFor', () => {
  it('sólo devuelve zonas con actividad curada; sin zona conocida no cae a cdmx', () => {
    expect(activityZoneFor('cdmx')).toBe('cdmx');
    expect(activityZoneFor('bogota')).toBe('bogota');
    expect(activityZoneFor(null)).toBeNull();
    expect(activityZoneFor(undefined)).toBeNull();
    expect(activityZoneFor('cancun')).toBeNull();
  });
});

describe('typicalActivityFor', () => {
  it('normaliza la zona y cae en cdmx sin zona o con zona desconocida', () => {
    expect(typicalActivityFor('cdmx', 8).zoneKey).toBe('cdmx');
    expect(typicalActivityFor('bogota', 8).zoneKey).toBe('bogota');
    expect(typicalActivityFor(null, 8).zoneKey).toBe('cdmx');
    expect(typicalActivityFor('cancun', 8).zoneKey).toBe('cdmx');
  });

  it('la franja sale de la hora inyectada', () => {
    expect(typicalActivityFor('cdmx', 8).band).toBe('morning');
    expect(typicalActivityFor('cdmx', 14).band).toBe('afternoon');
    expect(typicalActivityFor('cdmx', 20).band).toBe('evening');
    expect(typicalActivityFor('cdmx', 2).band).toBe('night');
  });

  it('cada zona × franja da 2–3 ítems', () => {
    for (const zone of ZONES) {
      for (const hour of [8, 14, 20, 2]) {
        const { items } = typicalActivityFor(zone, hour);
        expect(items.length, `${zone}@${hour}`).toBeGreaterThanOrEqual(2);
        expect(items.length, `${zone}@${hour}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it('todas las claves existen en ES y EN', () => {
    for (const zone of ZONES) {
      for (const hour of [8, 14, 20, 2]) {
        for (const key of typicalActivityFor(zone, hour).items) {
          expect(discoveryCopy.es[key], `es.${key}`).toBeTruthy();
          expect(discoveryCopy.en[key], `en.${key}`).toBeTruthy();
        }
      }
    }
  });

  it('cada franja tiene su rótulo traducido', () => {
    for (const band of BANDS) {
      const key = bandLabelKey(band);
      expect(discoveryCopy.es[key]).toBeTruthy();
      expect(discoveryCopy.en[key]).toBeTruthy();
      expect(discoveryCopy.en[key]).not.toBe(discoveryCopy.es[key]);
    }
  });

  it('la actividad no expone coordenadas ni cantidades', () => {
    for (const zone of ZONES) {
      for (const hour of [8, 14, 20, 2]) {
        for (const key of typicalActivityFor(zone, hour).items) {
          for (const locale of ['es', 'en'] as const) {
            const value = discoveryCopy[locale][key];
            expect(value, `${locale}.${key}`).not.toMatch(/\d/);
            expect(value, `${locale}.${key}`).not.toMatch(/-?\d+\.\d+/);
          }
        }
      }
    }
  });
});
