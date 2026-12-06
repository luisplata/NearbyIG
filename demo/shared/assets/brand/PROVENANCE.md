# Brand provenance

La marca es **NearBy / Proximity Social Network**, del cliente. Los vectores de
este directorio son los que entregó el cliente, no una reconstrucción propia: el
pipeline deriva cada artefacto desde `source/` y no se redibuja nada a mano.

## Fuente oficial — `source/`

| Campo | Valor |
|---|---|
| Origen | Entrega del cliente, carpeta `nearby_Logo/nearby_vectores_svg/` (copia local con fecha 2026-12-03) |
| Archivos | `nearby_icono.svg` (glyph, viewBox `352 431 648 674`) y `nearby_texto.svg` (wordmark + slogan, viewBox `1092 477 1287 618`) |
| Copia | Byte a byte, sin re-guardar ni reformatear (`sha256` de abajo = origen) |
| Licencia / uso | Marca del cliente. La entrega no trae licencia escrita: se usa como marca propia del producto. |

`nearby_logo_completo.svg` **no** se copia: es el lockup con fondo negro
full-bleed y lo que necesitamos son dos piezas por separado.

## `icon.svg`

Derivado de `source/nearby_icono.svg` por `node scripts/derive-brand.mjs`.

| Campo | Valor |
|---|---|
| Canvas | `512 × 512` |
| Tile | `<rect width="512" height="512" rx="116" fill="#09090B"/>` |
| Glyph | Los 6 `<path>` oficiales, sin reescribir (conservan `fill-rule="evenodd"`), en `#FECA31` |
| Escalado | Uniforme (nunca se deforma): `s = min(400/648, 400/674)` → `400/674 ≈ 0.593472` |
| Centrado | `tx = (512 − 648·s)/2 − 352·s ≈ −145.1869`, `ty = (512 − 674·s)/2 − 431·s ≈ −199.7864` |

Es decir: el glyph ocupa 384.57 × 400 px y queda con 56 px de aire arriba/abajo
y 63.7 px a los costados dentro del canvas de 512. Las fórmulas salen del
`viewBox` de la fuente y de la caja de 400 px, no de valores a ojo.

## `wordmark.svg` / `wordmark.png`

| Campo | Valor |
|---|---|
| Origen | `<g id="texto-nearby">` de `source/nearby_texto.svg` (4 paths compuestos) |
| Recorte | Sólo ese grupo. `texto-slogan`, `texto-proximity` y `texto-social-network` se descartan: el slogan lo pone la app con copy propio (`about.club`) |
| Color | `#FFFFFF` sobre transparente (el PNG de la app es blanco) |
| viewBox | bbox real del grupo, medido escaneando el alpha de un render a 4× (resvg): `1111 496 1248 460`. Sin márgenes manuales y sin los ~300 px de aire del SVG anterior |
| Derivado | `wordmark.png`, 900 px de ancho, rasterizado por `sync` (ya no es un binario editado a mano) |

## Derivados raster

`icon-192.png` / `icon-512.png` / `adaptive-foreground.png` / `wordmark.png`
conservan alpha (colorType 6). `icon-1024.png` se compone sobre `#09090B` y se
re-encoda a RGB (colorType 2): el App Store rechaza el icono con canal alpha.
`adaptive-foreground.png` es `icon.svg` anidado al 75 % dentro de un canvas
transparente de 1024 px (zona segura del launcher de Android); su
`backgroundColor` también es `#09090B`, así que el seam es invisible.

Todos los PNG se generan con `@resvg/resvg-js` en
`node scripts/sync-demo-assets.mjs` (§10 de `demo/CONTRACT.md`: generados y
anti-drift). Son derivados deterministas: mismo SVG + misma versión de resvg →
mismos bytes. Con `--no-raster` se reutilizan los PNG ya commiteados.

## Hashes

`node scripts/sync-demo-assets.mjs` verifica estas líneas en cada corrida: si un
SVG no coincide, el sync falla con un mensaje explícito. Los PNG no se comparan
por hash: se regeneran desde el SVG.

```text
sha256  source/nearby_icono.svg  bb0160fef3bd6cadfcf81dd98a7426ef33cfba7f49865271512c56ec742a6ab0
sha256  source/nearby_texto.svg  5ad3b9ddb1c4eb4a6e577838ea2797a7badb3a6f5d815605667285f88d89d20f
sha256  icon.svg                 c63b33acaf0f839668a7d027b1b8f09501dcd44bea89fb7b7cecf7056a6f3c60
sha256  wordmark.svg             9c920d99a017f22b42f0115c7aba0af5f9bda5091efb2e5af8dbbffe04c27833
```

Si cambia la fuente oficial: reemplazá `source/*.svg`, corré
`node scripts/derive-brand.mjs`, y actualizá los cuatro hashes.
