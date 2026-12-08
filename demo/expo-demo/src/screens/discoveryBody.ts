import type { DemoView } from '../state/types';

/**
 * Mapeo puro vista → cuerpo de descubrimiento. `radar` y el reservado `map`
 * comparten la misma composición; nunca existe un cuerpo sólo-mapa.
 */
export type DiscoveryBody = 'radarMap' | 'list';

export function bodyFor(view: DemoView): DiscoveryBody {
  return view === 'list' ? 'list' : 'radarMap';
}

/** `map` sigue siendo un valor interno del contrato, fuera de la navegación. */
export function isReservedMapView(view: DemoView): boolean {
  return view === 'map';
}

/**
 * Qué se pinta en el cuerpo de descubrimiento con `profileCount` perfiles
 * visibles.
 *
 * El estado vacío es de la **lista**, no del radar: el radar sin puntos sigue
 * diciendo algo (los anillos, el barrido, el mapa de la zona y el radio elegido
 * son la respuesta "no hay nadie a 2 km"), y taparlo con un cartel convierte una
 * vista en un error. El contador del encabezado ya comunica el 0.
 *
 * **Dos vacíos, no uno.** Sin filtros activos, la lista vacía significa "no hay
 * nadie en el radio": no hay nada que limpiar, así que el cartel no puede
 * ofrecer "Limpiar filtros". Con filtros activos sí: el CTA arregla lo que el
 * usuario puede arreglar. `filtered` viaja explícito para que la pantalla no
 * repita la regla de qué cuenta como filtro.
 *
 * **Tres vacíos, no dos.** Sin conexión, el vacío de la lista no es un problema
 * de filtros ni de densidad: es que no podemos ver a nadie. Por eso `offline`
 * gana sobre `emptyList` y `emptyDensity` cuando hay 0 perfiles, y el radar
 * sigue ganando sobre todo: taparlo con un cartel convierte la vista en un error
 * aunque no haya red. Con perfiles visibles la lista se muestra igual (son
 * perfiles de referencia, no presencia viva).
 *
 * Función pura a propósito: la demo no monta componentes en tests (no hay
 * renderer en el proyecto), así que la regla que se puede romper se testea acá y
 * la pantalla sólo la dibuja.
 */
export type DiscoveryLayout =
  | 'radarMap'
  | 'list'
  | 'emptyList'
  | 'emptyDensity'
  | 'emptyOffline';

export function discoveryLayout(
  view: DemoView,
  profileCount: number,
  filtered: boolean,
  offline = false,
): DiscoveryLayout {
  if (bodyFor(view) === 'radarMap') {
    return 'radarMap';
  }
  if (profileCount > 0) {
    return 'list';
  }
  if (offline) {
    return 'emptyOffline';
  }
  return filtered ? 'emptyList' : 'emptyDensity';
}

/**
 * ¿El vacío lleva el bloque de "actividad típica" debajo?
 *
 * Sólo `emptyDensity` y `emptyOffline`: son los vacíos que el usuario no puede
 * arreglar, así que un dato de contexto de la zona le dice algo. En `emptyList`
 * el CTA es limpiar filtros y la actividad sería ruido; `radarMap` no tiene
 * vacío que acompañar.
 */
export function showsTypicalActivity(layout: DiscoveryLayout): boolean {
  return layout === 'emptyDensity' || layout === 'emptyOffline';
}
