/**
 * Actividad típica por zona y franja horaria. Puro y sin reloj propio: la hora
 * entra como parámetro para que la regla se pueda testear sin congelar el tiempo.
 *
 * **Es contenido curado, no datos en vivo.** Resume qué suele pasar en la zona a
 * esa altura del día; no hay coordenadas, cantidades ni identidades, y no se
 * deriva de ningún agregado real (el presupuesto es 1 vCPU: nada de backend).
 * Autoría: equipo de NearbyIG, 2026-12-08, a revisar por el cliente antes del
 * release. Los textos viven en `discoveryCopy` (claves ES/EN) para que la
 * cobertura i18n los vigile sola.
 */
import type { DiscoveryCopyKey } from './discoveryCopy';

export type ActivityBand = 'morning' | 'afternoon' | 'evening' | 'night';

/** Las dos zonas demo del contrato. `zoneKey` desconocido cae en `cdmx`. */
export type ActivityZone = 'cdmx' | 'bogota';

/**
 * Cuatro franjas: 6–11 mañana, 12–17 tarde, 18–22 noche, resto madrugada.
 * El borde superior es exclusivo (`12` ya es tarde, `18` ya es noche, `23` ya es
 * madrugada) y la hora se espera en el rango 0–23 del reloj local.
 */
export function bandForHour(hour: number): ActivityBand {
  if (hour >= 6 && hour < 12) {
    return 'morning';
  }
  if (hour >= 12 && hour < 18) {
    return 'afternoon';
  }
  if (hour >= 18 && hour < 23) {
    return 'evening';
  }
  return 'night';
}

/** Clave de copy de la franja, para el rótulo del bloque. */
export function bandLabelKey(band: ActivityBand): DiscoveryCopyKey {
  switch (band) {
    case 'morning':
      return 'typicalBandMorning';
    case 'afternoon':
      return 'typicalBandAfternoon';
    case 'evening':
      return 'typicalBandEvening';
    case 'night':
      return 'typicalBandNight';
  }
}

/**
 * 2–3 actividades típicas por zona × franja. Comparten el pool de frases: la
 * zona elige cuáles se sienten propias (mercados y oficinas en CDMX, cafés y
 * plazas en Bogotá) y la franja decide el tono (traslados de mañana, cena y
 * bares de noche).
 */
const ACTIVITY: Record<ActivityZone, Record<ActivityBand, readonly DiscoveryCopyKey[]>> = {
  cdmx: {
    morning: ['typicalCommuters', 'typicalMarkets'],
    afternoon: ['typicalOffices', 'typicalCafes', 'typicalSquares'],
    evening: ['typicalDinner', 'typicalSquares'],
    night: ['typicalNightlife', 'typicalDinner'],
  },
  bogota: {
    morning: ['typicalCommuters', 'typicalCafes'],
    afternoon: ['typicalOffices', 'typicalMarkets', 'typicalCafes'],
    evening: ['typicalDinner', 'typicalSquares'],
    night: ['typicalNightlife', 'typicalQuiet'],
  },
};

/** Zona con actividad curada, o null si no hay zona conocida (C1). */
export function activityZoneFor(zoneKey: string | null | undefined): ActivityZone | null {
  return zoneKey === 'cdmx' || zoneKey === 'bogota' ? zoneKey : null;
}

/**
 * Actividad típica de `zoneKey` a la hora `hour`. `zoneKey` nulo o fuera del
 * contrato cae en `cdmx`, el centro por defecto de la demo.
 */
export function typicalActivityFor(
  zoneKey: string | null,
  hour: number,
): { zoneKey: ActivityZone; band: ActivityBand; items: readonly DiscoveryCopyKey[] } {
  const zone: ActivityZone = zoneKey === 'bogota' ? 'bogota' : 'cdmx';
  const band = bandForHour(hour);
  return { zoneKey: zone, band, items: ACTIVITY[zone][band] };
}
