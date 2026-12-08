/**
 * Copy del vacío de descubrimiento sin filtros.
 *
 * Vive acá y no en `demo/shared/copy.json` por la misma razón que `liveCopy`,
 * `mapCopy` y `prefsCopy`: el catálogo alimenta el `datasetId` del artefacto
 * congelado y cualquier clave nueva lo mueve. El estado "no hay nadie cerca" es
 * un caso de densidad real de la demo (una sola persona conectada), no una
 * pantalla del artefacto mock.
 *
 * **Un texto por causa.** `empty.filters` (catálogo) explica el vacío que el
 * usuario puede arreglar limpiando filtros; éste explica el que no depende de
 * él. Compartir un solo texto obligaba a mostrar "Limpiar filtros" con cero
 * filtros activos, que es la mentira que este cambio quita.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const discoveryCopy = defineCopy({
  es: {
    emptyDensity:
      'Todavía no hay nadie cerca. La demo muestra densidad con dos personas conectadas.',
  },
  en: {
    emptyDensity:
      'Nobody is nearby yet. The demo shows density with two people connected.',
  },
});

export type DiscoveryCopyKey = keyof typeof discoveryCopy.es;

/** Texto del vacío de descubrimiento: locale activo → ES → `[key]`. */
export const discoveryText = copyText(discoveryCopy);
