/**
 * Copy del basemap.
 *
 * Vive acá y no en `demo/shared/copy.json` por la misma razón que el copy live:
 * agregar claves al catálogo mueve el `datasetId` del artefacto congelado. El
 * mapa ilustrado tiene su leyenda en el catálogo (`discovery.mapLegend`); esto
 * es el estado de falla del basemap real y el marcador propio del radar, que no
 * existen en ese artefacto.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const mapCopy = defineCopy({
  es: {
    retry: 'Reintentar mapa',
    failed: 'mapa: {reason}',
    failWebgl: 'sin WebGL',
    failTimeout: 'timeout',
    failStyle: 'estilo',
    failContext: 'contexto WebGL',
    /** Marcador propio del radar: el centro siempre sos vos. */
    selfYou: 'vos',
    selfA11y: 'Tu ubicación, en el centro del radar',
  },
  en: {
    retry: 'Retry map',
    failed: 'map: {reason}',
    failWebgl: 'no WebGL',
    failTimeout: 'timed out',
    failStyle: 'style',
    failContext: 'WebGL context',
    selfYou: 'you',
    selfA11y: 'Your location, at the center of the radar',
  },
});

export type MapCopyKey = keyof typeof mapCopy.es;

/** Texto del basemap: locale activo → ES → `[key]`. */
export const mapText = copyText(mapCopy);
