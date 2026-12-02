# NearbyIG demos — runbook

Una demo mock del flujo NearbyIG que corre en web (Expo web) y en Android (APK de Expo),
más una landing, alimentadas por un único contrato compartido en `demo/shared/`; la web y
la landing se publican como un solo artefacto de GitHub Pages.

Todo es simulado salvo el fondo del radar de Expo: sin backend, sin auth, sin push, sin
geolocalización real, sin OAuth, sin persistencia, sin premium ni referidos. Ver
`CONTRACT.md`.

**Red = un host.** El único pedido externo es `tiles.openfreemap.org` (OpenFreeMap, tiles
vectoriales para el basemap del radar, sin API key ni cuenta), en el artefacto web **y** en
el APK. No hay Google Maps, Mapbox, `googleapis.com` ni un segundo host pedible: el estilo
es local, no se piden sprites y la auditoría `--strict` falla si aparece otro en el bundle
web. El proveedor ve IP, User-Agent y el mismo viewport de demo para todos (centro fijo +
zoom derivado del radio); sin cookies ni identificadores. Si el basemap no carga, la
ilustración local toma el relevo en cualquiera de las dos plataformas.

## Layout

| Path | Qué contiene |
|---|---|
| `demo/shared/` | Contrato: `fixtures.json`, `copy.json`, `design-tokens.json`, `photos.json`, `state-machine.md`, `golden/steps.json`, assets de marca y fuentes |
| `demo/landing/` | Landing estática (raíz del sitio) |
| `demo/expo-demo/` | Demo Expo: web y APK Android (consume `src/generated/`) |
| `demo/CONTRACT.md` | Inventario de pantallas, timers, diferencias permitidas y checklist de paridad (15 puntos) |
| `scripts/` | Tooling Node: validación, sync de assets/generados, ensamblado del sitio |

## Requisitos

- Node 22.18 o superior (probado con 22.18.0 / npm 10.9.3). Los scripts usan solo
  builtins de Node; `@resvg/resvg-js` es la única dependencia y solo se usa para
  rasterizar el icono de marca.
- Sin servicios externos, sin variables de entorno, sin secretos. La única dependencia
  externa de runtime es el basemap: `tiles.openfreemap.org` (sin key), y sólo desde el
  radar, en web y en el APK.

## Setup y verificación del contrato

```bash
npm install                                  # instala @resvg/resvg-js
node scripts/validate-fixtures.mjs           # esquema + reglas duras; imprime el datasetId
node scripts/sync-demo-assets.mjs            # regenera assets y bindings de la app y la landing
node scripts/sync-demo-assets.mjs --check    # falla si un generado quedó desactualizado
git diff --exit-code                         # gate de drift (lo mismo que corre CI)
```

`sync` es idempotente: la segunda ejecución no produce diff. Si `demo/expo-demo/` o
`demo/landing/` todavía no existen, los targets ausentes se informan como `skipped` y el
resto se genera igual.

Flags útiles:

```bash
node scripts/sync-demo-assets.mjs --target expo       # solo Expo
node scripts/sync-demo-assets.mjs --target landing    # solo landing
node scripts/sync-demo-assets.mjs --no-raster         # reusa los PNG de marca ya commiteados
```

## Checklist visual de la demo Expo

Vitest corre en Node y no renderiza: estos puntos se verifican a mano en el navegador
sobre `site/expo/` (o `expo export` + `assemble-site --strict`). Los puntos 2, 10 y 11
tienen además su versión en el APK del workflow `android` (ver
[`../docs/expo-native-dev.md`](../docs/expo-native-dev.md)). Sin servidores que queden
vivos al terminar la revisión.

1. **Cuadrado**: a 320, 360, 480, 768 y 1440 px de ancho, el radar es cuadrado
   (`side = floor(min(w, h))`): anillos circulares, sin elipses ni puntos fuera de su anillo.
2. **Composición**: un solo radar con basemap real de fondo (o la ilustración si el mapa
   falla), anillos + cruz, barrido de 6 s y exactamente una capa de 10 puntos; en web **y**
   en el APK, atribución OpenFreeMap/OpenMapTiles/OSM cuando hay tiles, leyenda "mapa
   simulado" cuando manda la ilustración, y caption + nota fuera del cuadrado.
3. **Mapa reservado**: no hay tab Mapa; `DemoView.map` no es alcanzable desde la UI.
4. **Reduced motion**: con `prefers-reduced-motion: reduce`, el barrido queda estático y
   los 10 puntos siguen visibles y tappables.
5. **Interacción**: cada punto abre el overlay del perfil; el radio y los filtros
   reposicionan los puntos sin cambiar de vista.
6. **Nav**: Lista → Radar → Pings → Perfil; Lista seleccionada en carga, RESET y refresh;
   Pings abre la bandeja y Perfil abre Ajustes sin cambiar la vista; badge sólo con pings.
7. **Header**: wordmark "NearBy" + "PROXIMITY SOCIAL NETWORK" sin truncar a 320 px; sin chip DEMO;
   switch de visibilidad de 44 px; label DEMO visible en Acerca de.
8. **Overlay safety**: con perfil o chat abierto, el switch del header no responde y el
   overlay sigue abierto; Ajustes y header muestran el mismo estado.
9. **Foco**: tabular por la barra y el header deja foco visible en cada control; los
   targets son ≥ 44 px y los labels accesibles incluyen nombre y distancia.
10. **Red**: en web, abrir Radar y mirar DevTools Network: debe haber **un único** host
    externo, `tiles.openfreemap.org` (TileJSON, tiles y glifos; sin sprite, sin key ni
    cookie). En el APK se verifica **por código**, no por DevTools: `src/map/style.ts` es la
    única fuente de URLs del estilo y no hay `sprite`. La lista y la landing no piden
    tiles; recargar sin red deja la ilustración, los 10 puntos y los timers funcionando.
11. **Atribución**: con tiles cargados —en web y en el APK—, el chip de la esquina inferior
    derecha se lee completo a 320 px (dos líneas como máximo, sin elipsis), no recibe foco
    y anuncia el texto completo; el motor no monta su propio control (web
    `attributionControl: false`; APK las cuatro props en `false`). Con el mapa caído no
    aparece y vuelve la leyenda "mapa simulado".
12. **Bundle web**: `expo export` emite el chunk `maplibre-gl-*.js` aparte; el entry no
    evalúa MapLibre hasta entrar a Radar. En el APK ese chunk no existe: el motor es
    MapLibre Native, compilado en el binario.

## Golden de regresión

`demo/shared/golden/expected.json` tiene un único productor: el reducer Expo.
Se regenera con `npm --prefix demo/expo-demo run golden:update`, después del sync,
y la demo compara sus digests contra ese archivo.

```bash
node scripts/sync-demo-assets.mjs
npm --prefix demo/expo-demo run golden:update   # regenera shared/golden/expected.json
node scripts/sync-demo-assets.mjs               # copia el expected.json a test/golden/
npm --prefix demo/expo-demo run test
```

## App

```bash
# Expo web
npm --prefix demo/expo-demo ci
npm --prefix demo/expo-demo run typecheck
npm --prefix demo/expo-demo run test          # golden de regresión (Vitest) + selectores + formato
(cd demo/expo-demo && EXPO_BASE_URL="" npx expo export --platform web --output-dir dist --clear)
```

El binario Android no sale de esos comandos: se compila en el workflow `android`
(`workflow_dispatch`, un ABI por default) y el entorno de máquina —JDK 17, SDK 37, dev
client y keep de R8— está en [`../docs/expo-native-dev.md`](../docs/expo-native-dev.md).

Tests del tooling Node (denylist del artefacto, hosts benignos acotados, guard de no
reintroducción del stack retirado):

```bash
npm run test:scripts
```

### Modo live (backend local)

**Resultado:** la misma demo con el descubrimiento del backend, sin cambiar el
artefacto publicado. **Con API configurada la sesión arranca sola**: no hay
switch Mock/Live. Sin API (ni `EXPO_PUBLIC_API_URL` ni `?api=`) la barra no se
monta y el build queda igual que siempre: dataset del build, cero llamadas de red.
Si la API falla, la app sigue con el dataset y muestra el aviso.

```bash
# 1. backend (otra terminal)
cd backend && docker compose -f compose.yml -f compose.dev.yml up --build -d

# 2. build web con el modo live habilitado
cd demo/expo-demo
EXPO_PUBLIC_API_URL=http://localhost:3000 EXPO_BASE_URL="" npx expo export --platform web --output-dir dist
npm run serve:dist          # http://localhost:8081

# 3. abrir http://localhost:8081 (la sesión live arranca sola)
```

| Pieza | Qué usa | Detalle |
|---|---|---|
| Base de la API | `?api=` > `localStorage` > `EXPO_PUBLIC_API_URL` | Un túnel cambia de URL sin rebuild. Si el override guardado ya no resuelve, se descarta una vez y se reintenta contra la del build |
| Zona demo | `?zone=` > `localStorage['nearbyig.demoZone']` | Define la región: `cdmx → mx`, `bogota → co`. `?zone=off` la borra (no hay default) |
| Sesión | `POST /auth/demo-session` | Token **en memoria**; refresh = sesión nueva. Si la zona es de otra región, se cierra y se abre allá |
| Presencia | `PUT /presence` cada 8 s | Punto del GPS o `demoZoneKey`; el TTL es 12 s |
| Ubicación | `navigator.geolocation` **con gesto** | "Usar mi ubicación" es el único disparo; sin permiso, no disponible o punto fuera de zona se abre el **sheet de zona** con el motivo |
| Descubrimiento | `GET /discovery` | Radio y filtros server-side; medidas `distanceM`/`bearingDeg` |
| Actualización | `GET /events` (SSE, ticket) | Fallback a `GET /events/poll?cursor=` con dedupe por `seq` |
| Selector de perfil | `GET /demo/profiles` | Muestra `inUse`; claim libre y takeover **confirmado** |
| Falla | — | Si la API no responde, vuelve al dataset con un aviso visible |

El modo live **no se publica**: `/expo/` sigue siendo el artefacto sin red. El puerto
8081 está en la allowlist de CORS del backend (junto con 4173 y 8080 y los túneles
de desarrollo, ver más abajo).

#### Probar desde el móvil con un túnel (ngrok)

Sirve para probar con la ubicación real del teléfono. El túnel de la **página** es
el que tiene que entrar en CORS (ver `backend/README.md`): el navegador compara el
origen de la página contra lo que declara la API.

```bash
# 1. backend en el compose (ya expone :3000 en el host)
cd backend && docker compose -f compose.yml -f compose.dev.yml up --build -d

# 2. túnel de la API (queda https://<algo>.ngrok-free.app → localhost:3000)
ngrok http 3000

# 3. build web que se sirve en 8081 y túnel de la página
cd demo/expo-demo
EXPO_PUBLIC_API_URL=https://<api>.ngrok-free.app EXPO_BASE_URL="" npx expo export --platform web --output-dir dist
npm run serve:dist          # http://localhost:8081
# en otra terminal:
ngrok http 8081

# 4. abrir en el móvil https://<pagina>.ngrok-free.app/?api=https://<api>.ngrok-free.app
```

`?api=` viaja en la URL de la página y queda guardado en `localStorage`, así que
las siguientes visitas no necesitan la query. `?api=off` borra el override y
vuelve a la base del build. Sólo se aceptan `http(s)://`: cualquier otra cosa se
descarta en silencio.

> El GPS sólo funciona en contexto seguro (HTTPS o `localhost`). Un túnel HTTPS
> cumple; `http://192.168.x.x:8081` no, y ahí el sheet de zona lo dice.
>
> La primera visita pide la zona (o el botón de ubicación) **antes** de abrir
> sesión: sin zona no hay región que pedirle al backend. La elección se guarda y
> una recarga ya no vuelve a preguntar. `?zone=bogota` es el atajo para probar la
> región `co` desde el móvil.

Smoke real del flujo con el **mismo** cliente, sin navegador:

```bash
EXPO_PUBLIC_API_URL=http://localhost:3000 LIVE_SMOKE=1 npm --prefix demo/expo-demo run smoke:live
# región co: la zona elegida manda, igual que en la app
EXPO_PUBLIC_API_URL=http://localhost:3000 EXPO_PUBLIC_DEMO_ZONE=bogota LIVE_SMOKE=1 npm --prefix demo/expo-demo run smoke:live
```

> **Git Bash / MSYS**: `EXPO_BASE_URL=/expo` se reescribe a una ruta de Windows. Prefijá
> el comando con `MSYS_NO_PATHCONV=1` (o usá PowerShell/cmd).
> El export imprime `Using (experimental) base path: ...`; verificá que diga `/expo` y no
> una ruta `C:/Program Files/...`.

El export de Expo es determinista: el mismo commit produce el mismo hash de bundle. La
demo navega por estado (sin `expo-router`): la URL nunca cambia y refrescar siempre sirve
`/expo/index.html`.

## Sitio local (raíz + /expo/ + /contract/)

```bash
node scripts/assemble-site.mjs                  # ensambla site/ con la landing, la demo y el doc del contrato
node scripts/assemble-site.mjs --check-only     # audita site/ (denylist, hosts, index.html)
node scripts/assemble-site.mjs --check-only --strict   # además trata un target faltante como error
npx serve@14 site -l 4173                       # preview: http://localhost:4173/
```

`--check-only` sin `--strict` devuelve 0 cuando el único problema es un target que
todavía no se construyó (lo lista como `pending`), y devuelve 1 si encuentra archivos
de la denylist (ZIP, keystore, `.env`, config Firebase, `node_modules`, `*.map`),
hosts prohibidos o secretos. `--strict` además exige las tres `index.html`, la landing
con `noindex`, enlaces relativos y el `datasetId` del contrato.

## Landing

`demo/landing/` no tiene texto visible ni colores escritos a mano:

| Archivo | Rol |
|---|---|
| `index.html` | estructura y claves `data-copy` / `data-copy-alt` |
| `styles.css` | layout; sólo consume variables de `generated/tokens.css` |
| `main.js` | hidrata copy, `datasetId`, `schemaVersion` y `<title>` |
| `generated/dataset.js` | `datasetId`, `schemaVersion` y catálogo de copy (sync) |
| `generated/tokens.css` | paleta y escalas desde `design-tokens.json` (sync) |
| `assets/brand`, `assets/fonts` | marca y fuentes locales (sync) |

Enlaces siempre relativos (`./expo/`), así la landing funciona en `/` y en
`/NearbyIG/` sin conocer el base path. `scripts/lib/landing.test.mjs` verifica que todas
las claves existan, que no haya hosts externos y que el `datasetId` generado coincida
con el del contrato.

## Publicación en GitHub Pages

Un único workflow (`.github/workflows/pages.yml`) publica un único artefacto:

| Ruta del sitio | Origen |
|---|---|
| `/` | `demo/landing/` |
| `/expo/` | `demo/expo-demo/dist/` |

- Dispara en `push` a `main`, en `pull_request` y con `workflow_dispatch`. Los PR sólo
  corren `checks`: nunca publican.
- `actions/configure-pages@v5` corre **antes** de los builds y aporta el base path real
  (vacío en sitio de usuario, `/NearbyIG` en sitio de proyecto). Lee el sitio con
  `pages: read` declarado a nivel workflow; los jobs que no construyen (checks) no lo
  ejecutan.
- Gate previo al upload: `validate-fixtures`, `sync --check`, tests de tooling,
  typecheck/tests de Expo, export y
  `assemble-site.mjs --strict site` (3 `index.html` + denylist + hosts + datasetId +
  `lang="es"` del documento de Expo).
- `pages:write` e `id-token:write` viven **sólo** en el job `deploy`; environment
  `github-pages`; `timeout-minutes: 25`.
- **No habilita Pages.** Pages ya está habilitado en el repo con Source: GitHub Actions;
  el primer deploy ya se completó. Runbook y verificación en
  [`docs/pages-handoff.md`](../docs/pages-handoff.md).

Comandos equivalentes a mano:

```bash
npm ci && npm --prefix demo/expo-demo ci
node scripts/validate-fixtures.mjs
node scripts/sync-demo-assets.mjs --check
npm run test:scripts
npm --prefix demo/expo-demo run typecheck && npm --prefix demo/expo-demo run test
(cd demo/expo-demo && MSYS_NO_PATHCONV=1 EXPO_BASE_URL=/expo npx expo export --platform web --output-dir dist --clear)
PAGES_BASE_PATH="" node scripts/assemble-site.mjs --strict site
python -m http.server 4190 --directory site
```

## Base path

| Contexto | `EXPO_BASE_URL` | Links de la landing |
|---|---|---|
| Sitio de proyecto (`usuario.github.io/NearbyIG`) | `/NearbyIG/expo` | relativos (`./expo/`) |
| Sitio de usuario (`usuario.github.io`) | `/expo` | relativos |

Expo exige barra inicial y prohíbe la final. La landing nunca hardcodea el base path:
usa solo rutas relativas.

`assemble-site.mjs` acepta `PAGES_BASE_PATH` para verificar que el `index.html` de
Expo declara el `<base href>` esperado:

```bash
PAGES_BASE_PATH="" node scripts/assemble-site.mjs
# Sitio de proyecto (Git Bash/MSYS convierte /NearbyIG en ruta de Windows):
MSYS_NO_PATHCONV=1 PAGES_BASE_PATH=/NearbyIG node scripts/assemble-site.mjs --strict site
```

## Reglas que no se negocian

- `demo/shared/*.json` es la única fuente de fixtures, copy, tokens y avatares. No se
  edita lo generado (`src/generated/`, `landing/generated/`, `assets/`).
- No corras `prettier` sobre los generados: el gate de drift los compara
  byte a byte y el formateo los reescribiría.
- Nada de `lat`/`lng`, URLs externas, binarios de retratos ni configuración Firebase.
- El ZIP del prototipo queda gitignored: sólo se extrajo `public/icon.svg`.
- Un cambio de copy o de fixtures se propaga regenerando, no copiando strings.

## Advertencias conocidas

- `npm audit` en `demo/expo-demo` reporta 3 avisos moderados (`minimatch` vía
  `@expo/fingerprint`). El fix exige un downgrade breaking de la cadena de Expo, así que
  queda como warning rastreado: no se aplica y no bloquea el deploy. El artefacto se
  audita igual por denylist, hosts y secretos en `assemble-site.mjs --strict`.
- El bundle de Expo incluye el asset URL de Expo Go y los defaults de CanvasKit del
  engine web (código muerto). No son requests de la
  demo: quedan como excepciones exactas y acotadas en `scripts/lib/denylist.mjs`
  (`demo/CONTRACT.md` §11). La auditoría de red real sigue pendiente de navegador (W3).
