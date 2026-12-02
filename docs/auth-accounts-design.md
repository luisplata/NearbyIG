# Diseño — cuentas reales sobre la demo

> Estado: backend implementado (migración `010`, `POST /auth/google`, `PATCH /me`,
> tests de contrato y typecheck). Falta la pantalla de login/onboarding del cliente
> y el ID token real para el E2E.
> Objetivo: login con Google, onboarding y perfil editable sin romper el flujo demo
> por slots que ya funciona.

## Decisión en una línea

La cuenta real vive en `accounts`; su perfil vive en `profiles` con
`account_id` y `demo_slot = NULL`. El catálogo demo no se toca: sus filas siguen
teniendo slot y se resiembran igual. Una sesión real es una fila de `sessions`
con `account_id` y sin slot.

## Por qué no una tabla de perfiles aparte

Discovery, presencia, pings, chat y bloqueos ya consultan `profiles` por
`(region_key, profile_id)`. Un `user_profiles` paralelo obliga a duplicar cada
consulta y cada regla de bloqueo. La fila real en `profiles` reusa todo el motor;
solo hay que relajar dos constraints que hoy asumen "sin slot = invitado".

## Modelo

### `accounts`

| Columna | Tipo | Nota |
|---|---|---|
| `account_id` | uuid PK | opaca |
| `google_sub` | text UNIQUE NOT NULL | identidad estable de Google |
| `email` | text | del token; no se usa para login |
| `email_verified` | boolean | del token |
| `name` | text | nombre de Google, solo para el onboarding |
| `picture_url` | text | avatar de Google, si viene |
| `age_confirmed_at` | timestamptz | gate 18+ |
| `terms_accepted_at` | timestamptz | consentimiento legal |
| `created_at` / `updated_at` | timestamptz | |
| `deleted_at` | timestamptz | borrado suave; revoca sesiones y saca el perfil de discovery |

### `profiles` (columnas nuevas)

| Columna | Tipo | Nota |
|---|---|---|
| `account_id` | uuid NULL UNIQUE FK | `NULL` = fila de catálogo demo |
| `status_text` | text NULL | texto libre del usuario; gana sobre `status_key` |
| `bio_text` | text NULL | texto libre; gana sobre `bio_key` |
| `photo_url` | text NULL | foto subida; gana sobre el avatar procedural |

Reglas:

- `account_id IS NULL OR demo_slot IS NULL`: una cuenta nunca ocupa slot demo.
- `source_type = 'guest' ⇒ demo_slot IS NULL` (se relaja el bicondicional actual).
- Las filas de cuenta se crean con `demo_slot = NULL`, `source_type = 'human'`,
  `distance_m`/`bearing_deg` en un valor válido pero **ignorado**: cuando hay
  presencia viva, discovery recalcula la distancia real; el vector estático solo
  existe para satisfacer el NOT NULL y el fallback sin GPS.
- `photo_id` sigue siendo NOT NULL: a una cuenta se le asigna un `phXX` de
  fallback; el cliente usa `photoUrl` si está presente.
- `seeks`/`offers` se llenan con un default (`coffee` / `design`) al crear el
  perfil y el onboarding los edita. Así la fila siempre cumple el contrato.

### `sessions` (columnas nuevas)

| Columna | Tipo | Nota |
|---|---|---|
| `account_id` | uuid NULL FK | `NULL` = sesión demo por slot |

Se relaja `sessions_guest_slot_chk` igual que en `profiles`. El guard no cambia:
sigue leyendo `session_id`, `region_key`, `profile_id`, `demo_slot` y
`source_type`. `AuthContext` suma `accountId: string | null` para que los
controllers sepan si hay una cuenta detrás.

## Estado de implementación

- `backend/sql/010_accounts.sql`: `accounts`, `profiles.account_id`,
  `status_text`, `bio_text`, `photo_url`, `onboarding_pending`,
  `sessions.account_id` y los dos CHECK relajados.
- `backend/src/auth/google-verifier.ts`: verificador real con
  `google-auth-library` + verificador fake para tests.
- `backend/src/auth/accounts.service.ts`: upsert de cuenta, alta de perfil con
  defaults, sesión y JWT.
- `POST /auth/google` y `PATCH /me` declarados en el contrato y generados en el
  cliente TS.
- El cliente ya tiene `loginWithGoogle` y `updateMe` en `live/api.ts`, y la UI
  muestra `statusText`/`bioText` cuando existen. Falta la pantalla.

## Flujo

1. `POST /auth/google` con `{ idToken, regionKey }`.
2. El backend verifica `iss`, `aud`, `exp` y firma con `google-auth-library`.
3. Upsert de `accounts` por `google_sub`.
4. Si la cuenta no tiene perfil:
   - se crea `profiles` con nickname de Google, iniciales, intención
     `networking`, `seeks: ['coffee']`, `offers: ['design']`, `photo_id` de
     fallback y `demo_slot = NULL`;
   - la respuesta marca `onboardingRequired: true`.
5. Se emite el JWT actual y se inserta la sesión con `account_id`.
6. El cliente, si `onboardingRequired`, muestra el onboarding (nickname, estado,
   Busco/Ofrezco, foto, 18+, términos) y guarda con `PATCH /me`.
7. Recién cuando la persona actualiza presencia y está `visible`, aparece en
   discovery. El perfil recién creado no se descubre solo.

## Contrato

- `POST /auth/google` público, body `{ idToken, regionKey }`, response
  `AccountSession` (misma forma que `DemoSession` + `onboardingRequired`).
- `PATCH /me` con `ProfileUpdate`:
  `nickname?`, `statusText?`, `bioText?`, `seeks?`, `offers?`,
  `instagramHandle?`, `photoUrl?`, `ageConfirmed?`, `termsAccepted?`.
  Devuelve `SelfProfile`.
- `ProfileSummary` y `SelfProfile` suman `statusText?`, `bioText?`, `photoUrl?`.
  El cliente prefiere el texto/URL y cae a las claves/avatar actuales. Es
  aditivo: un server viejo sigue siendo válido.
- `DiscoveryResult` hoy tiene `maxItems: 10` (los 10 slots demo). Con cuentas
  reales eso es un techo falso: sube a 100 o se elimina. Decisión pendiente.

## Migración `010_accounts.sql`

1. Crear `accounts`.
2. Agregar `profiles.account_id`, `status_text`, `bio_text`, `photo_url`.
3. Agregar `sessions.account_id`.
4. Relajar los dos `CHECK` de guest/slot y agregar el de cuenta/slot.
5. Índices: `accounts(google_sub)` único (ya), `profiles(account_id)` único
   parcial, `sessions(account_id)`.
6. Down: revertir columnas y constraints; no borra cuentas por accidente.

El seed no toca filas con `account_id`: su `ON CONFLICT` está acotado a
`(region_key, profile_id)` del catálogo. Una cuenta sobrevive a un reseed.

## Rollout

- `AUTH_GOOGLE_ENABLED=0` por defecto: la demo sigue con slots.
- Con los client IDs configurados, el cliente muestra "Continuar con Google" y
  el flujo demo queda como opción secundaria.
- `DEMO_SLOTS_ENABLED=1` para la demo del cliente; se apaga el día que haya
  usuarios reales.
- Los tests de integración usan un `TokenVerifier` fake; el real solo se
  ejercita en staging con una cuenta de prueba.

## Riesgos y decisiones abiertas

| Tema | Riesgo | Propuesta |
|---|---|---|
| Fotos | Sin storage definido, `photo_url` no tiene dónde vivir | Disco del VPS con volumen para la demo; R2/S3 cuando haya usuarios. |
| Persistencia de sesión | Hoy el token vive en memoria y se pierde al recargar | Para cuentas reales, guardar el JWT en almacenamiento seguro; el modo demo sigue en memoria. |
| Cap de discovery | `maxItems: 10` es un techo de demo | Subir a 100 antes de abrir cuentas. |
| 18+ | Play/App Store y legal | Gate en onboarding, fecha en `accounts`. |
| Borrado de cuenta | Play lo exige y ya hay página | `deleted_at`, revocar sesiones, borrar media y sacar de discovery. |
| iOS | Guideline 4.8 | Sign in with Apple antes del release iOS. |

## Lo que NO entra en esta slice

- Push/notificaciones y ubicación en segundo plano.
- Instagram OAuth (no existe para cuentas personales).
- Feed de Instagram.
- Migración de usuarios demo a cuentas.
