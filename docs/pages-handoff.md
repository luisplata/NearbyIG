# Handoff — landing y páginas legales en GitHub Pages

Estado: **Pages habilitado** con **Source: GitHub Actions**. Pages publica **sólo** la
landing y las páginas legales. La app Expo y el doc del contrato viven en
**nearbyig.tech** (Caddy/VPS), que es el origen canónico: duplicar la app acá dejaba un
segundo login con Google roto por `origin_mismatch` en un link que cualquiera podía
compartir.

El workflow `.github/workflows/pages.yml` está commiteado y publica en cada push a
`main`; **no** habilita Pages por sí mismo (el sitio ya existe; el workflow sólo sube el
artefacto).

## 1. Estado del sitio y cómo volver a habilitarlo

Ya está configurado así, no hace falta repetirlo:

1. `https://github.com/luisplata/NearbyIG/settings/pages`.
2. **Build and deployment → Source: GitHub Actions** (no “Deploy from a branch”: este
   repo no publica desde una rama).

Si alguna vez se deshabilita, el job `deploy` falla al publicar con
`Get Pages site failed` / `Resource not accessible`. No es un bug: es el gate. El build
no consulta el sitio (no hay `configure-pages` ni base path): sólo copia archivos.

## 2. Publicar

Cualquiera de estas dos opciones dispara el mismo workflow:

```bash
# opción A: ejecución manual
gh workflow run pages.yml
gh run watch

# opción B: push a main (el workflow escucha push y workflow_dispatch)
git push origin main
```

El workflow tiene tres jobs:

| Job | Qué hace | Cuándo |
|---|---|---|
| `checks` | valida fixtures, drift de generados, tests de tooling, typecheck y tests de Expo | siempre, incluidos PR |
| `build` | copia `demo/landing/` a `pages-site/`, reescribe el enlace `./expo/` al origen canónico y sube el artefacto | push a `main` y manual |
| `deploy` | publica el artefacto con `pages:write` + `id-token:write` | sólo `main`, después de `build` |

Ningún paso habilita Pages, ni pide secretos, ni hace `git push`. `build` no instala
Node: no hay nada que compilar.

## 3. Verificar la publicación

URLs vivas (sitio de proyecto):

| Ruta | Contenido |
|---|---|
| `https://luisplata.github.io/NearbyIG/` | landing con datasetId |
| `https://luisplata.github.io/NearbyIG/privacidad/` | política de privacidad |
| `https://luisplata.github.io/NearbyIG/terminos/` | términos |
| `https://luisplata.github.io/NearbyIG/eliminar-cuenta/` | baja de cuenta |
| `https://luisplata.github.io/NearbyIG/seguridad-infantil/` | estándares de seguridad infantil (CSAE/CSAM) |

La URL pública de los estándares de seguridad infantil para Play Console es
`https://nearbyig.tech/seguridad-infantil/` (la publica `web-vps.yml`).

La app **no** está acá: el botón “Abrir la app” navega a
`https://nearbyig.tech/expo/` (la copia de Pages reescribe el `./expo/` de la fuente).
El doc del contrato está en `https://nearbyig.tech/contract/`.

Checklist de aceptación:

1. Las cinco rutas responden 200 y refrescan sin 404 (son directorios con `index.html`).
2. La landing muestra `datasetId` y `schemaVersion`; “Acerca de” de la demo muestra
   **los mismos** valores.
3. “Abrir la app” lleva a `nearbyig.tech/expo/` y no a un 404 bajo `/NearbyIG/`.
4. DevTools → Network en la landing: sólo requests al mismo origen.
5. La landing responde `noindex` (`<meta name="robots" content="noindex, nofollow">`).
6. `/NearbyIG/expo/` responde 404: la app no se publica acá a propósito.

Para conocer el datasetId vigente en cualquier momento:

```bash
node scripts/validate-fixtures.mjs   # imprime el datasetId del contrato
```

## 4. Si algo falla

| Síntoma | Causa probable | Acción |
|---|---|---|
| `Get Pages site failed` | Pages deshabilitado | re-habilitar `Source: GitHub Actions` (paso 1) |
| `Resource not accessible by integration` en deploy | falta `pages: write` / `id-token: write` | revisar que los permisos sigan en el job `deploy` |
| El job `checks` falla en “anti-drift” | un generado quedó desactualizado | `npm run sync` y commitear |
| “la copia de Pages todavía enlaza ./expo/” | la fuente cambió el href | ajustar el `sed` del job `build` |
| 404 en `nearbyig.tech/expo/` | el deploy del VPS no corrió | revisar el workflow `web-vps` |

## 5. Rollback

- Despublicar: Settings → Pages → Source → *None* (o borrar el environment
  `github-pages`). El sitio deja de servirse; los commits quedan intactos.
- Revertir el workflow: `git revert <commit de ci>` y push. No hay artefactos
  commiteados: `site/`, `dist/` y `build/` están gitignored.
