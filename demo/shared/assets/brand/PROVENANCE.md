# Brand provenance

## `icon.svg`

| Campo | Valor |
|---|---|
| Origen | Logo entregado por el cliente el 2026-11-30 (NearBy / Proximity Social Network) |
| Vectorización | Reconstruido como geometría propia: hexágono abierto, "N" interno y tres triángulos. No es un trace automático del PNG: se limpiaron uniones y espesores para que lea a 24 px. |
| Uso | Icono de marca de la landing y de ambas demos; fuente del favicon y del icono nativo |
| Licencia / uso | Marca del cliente. |

El ZIP del prototipo original está gitignored y **nunca** se commitea: contenía
material sensible (keystore, `.env.example`, config Firebase) que no debe entrar
al repositorio ni al artefacto de Pages.

## `wordmark.svg` / `wordmark.png`

| Campo | Valor |
|---|---|
| Origen | Wordmark "NearBy" del logo del cliente |
| Construcción | Texto convertido a paths con Yellowtail (SIL Open Font License) y ajustado al kerning del logo. El SVG es la fuente; el PNG (900 px de ancho, blanco sobre transparente) es el derivado para la app. |
| Uso | Header de la app, landing y material de tienda |

## Derivados

`icon-192.png` y `icon-512.png` se generan desde `icon.svg` con
`@resvg/resvg-js` en `node scripts/sync-demo-assets.mjs` (ver `ASSET PIPELINE` en
`demo/CONTRACT.md`). Son derivados deterministas: mismo SVG + misma versión de resvg →
mismos bytes. Con `--no-raster` se reutilizan los PNG ya commiteados.

`icon-1024.png` es el mismo rasterizado a 1024 px: es el tamaño que exige el App Store
y el que declaramos como `icon` nativo y como imagen del splash. `adaptive-foreground.png`
es el `icon.svg` anidado al 75 % dentro de un canvas transparente de 1024 px (zona segura
del launcher de Android, `android.adaptiveIcon.foregroundImage`). Ninguno de los dos lo
consume el bundle web: sólo se copian al target `expo`.

`wordmark.png` se rasteriza del SVG una sola vez (900 px) y se versiona porque el
header nativo lo importa con `require()`: Metro no carga SVG sin transformer.

## Hashes

El hash lo verifica `node scripts/sync-demo-assets.mjs` en cada corrida: si el SVG no
coincide con lo registrado acá, el sync falla con un mensaje explícito y hay que
regenerar los PNG y actualizar esta tabla. Los PNG no se comparan por hash: se
regeneran desde el SVG.

```text
sha256  icon.svg        09cbe6882d8bf86f979593e5e5d88c4c9379cf30ae73e95ed78acfdb21394741
sha256  wordmark.svg    3004c57f7d853e1f77470c122f35ce281d432fb17c24512a8f9ee2d5137cb8ea
```
