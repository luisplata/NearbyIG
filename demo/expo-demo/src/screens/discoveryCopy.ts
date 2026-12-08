/**
 * Copy del vacío de descubrimiento y de la actividad típica.
 *
 * Vive acá y no en `demo/shared/copy.json` por la misma razón que `liveCopy`,
 * `mapCopy` y `prefsCopy`: el catálogo alimenta el `datasetId` del artefacto
 * congelado y cualquier clave nueva lo mueve. El estado "no hay nadie cerca" es
 * un caso de densidad real de la demo (una sola persona conectada), no una
 * pantalla del artefacto mock.
 *
 * **Un texto por causa.** `empty.filters` (catálogo) explica el vacío que el
 * usuario puede arreglar limpiando filtros; éstos explican los que no dependen
 * de él: densidad real (`emptyDensity`) y falta de conexión (`emptyOffline`).
 * Compartir un solo texto obligaba a mostrar "Limpiar filtros" con cero filtros
 * activos, que es la mentira que este cambio quita.
 *
 * La **actividad típica** es contenido curado: dice qué suele pasar en la zona a
 * esa franja, no quién está conectado ahora. Nunca lleva coordenadas, cantidades
 * ni identidades; el rótulo y la nota lo aclaran.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const discoveryCopy = defineCopy({
  es: {
    // Sin filtros y con red: nadie en el radio. Sin "dos personas" (la demo
    // single-device nunca las muestra).
    emptyDensity:
      'Todavía no hay nadie en este radio. La demo muestra gente cuando hay más de una sesión abierta.',
    // Sin conexión: la causa es la red del device, no la densidad ni los filtros.
    emptyOffline: 'Sin conexión: no podemos ver quién está cerca ahora.',

    typicalTitle: 'Actividad típica',
    typicalNote: 'Datos de referencia de la zona, no presencia en vivo.',
    typicalBandMorning: 'Mañana',
    typicalBandAfternoon: 'Tarde',
    typicalBandEvening: 'Noche',
    typicalBandNight: 'Madrugada',
    typicalCommuters: 'Gente rumbo al trabajo y al colegio.',
    typicalCafes: 'Cafés y panaderías con movimiento.',
    typicalMarkets: 'Mercados y puestos de comida abiertos.',
    typicalOffices: 'Oficinas y almuerzos largos.',
    typicalSquares: 'Plazas y parques con gente paseando.',
    typicalDinner: 'Cenas tempranas y terrazas.',
    typicalNightlife: 'Bares y música hasta tarde.',
    typicalQuiet: 'Calles tranquilas y pocos locales abiertos.',
  },
  en: {
    emptyDensity:
      'Nobody is in this radius yet. The demo shows people when more than one session is open.',
    emptyOffline: 'No connection: we cannot see who is nearby right now.',

    typicalTitle: 'Typical activity',
    typicalNote: 'Reference data for the zone, not live presence.',
    typicalBandMorning: 'Morning',
    typicalBandAfternoon: 'Afternoon',
    typicalBandEvening: 'Evening',
    typicalBandNight: 'Late night',
    typicalCommuters: 'People heading to work and school.',
    typicalCafes: 'Cafés and bakeries busy.',
    typicalMarkets: 'Markets and food stalls open.',
    typicalOffices: 'Offices and long lunches.',
    typicalSquares: 'Squares and parks with people strolling.',
    typicalDinner: 'Early dinners and terraces.',
    typicalNightlife: 'Bars and music late into the night.',
    typicalQuiet: 'Quiet streets and few places open.',
  },
});

export type DiscoveryCopyKey = keyof typeof discoveryCopy.es;

/** Texto del vacío de descubrimiento: locale activo → ES → `[key]`. */
export const discoveryText = copyText(discoveryCopy);
