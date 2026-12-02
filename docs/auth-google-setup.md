# Google Sign-In — checklist para desbloquear el login real

> Tiempo estimado: 15 minutos. No hace falta Firebase, ni `google-services.json`, ni
> client secret. Solo client IDs públicos y un SHA-1.

## Lo que necesito de vos

1. **Web client ID** (`...apps.googleusercontent.com`).
2. **Android client ID**.
3. **SHA-1** del certificado correcto (ver abajo).
4. Una cuenta de Google de prueba para hacer el E2E.

No me mandes el keystore, ni contraseñas, ni el client secret. Los client IDs son
públicos: viajan en el bundle y en la config del backend.

## 1. Proyecto y pantalla de consentimiento

1. Crear un proyecto en [Google Cloud Console](https://console.cloud.google.com/).
2. **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - Publishing status: **Testing** (no hace falta verificación para estos scopes).
   - App name: `NearBy`.
   - Support email: el del proyecto.
   - Scopes: `openid`, `email`, `profile`. Nada más: no pedimos Instagram ni
     contactos, y con estos tres Google no revisa la app.
   - Test users: agregá la cuenta de Google que vamos a usar para probar.

## 2. Web client

**APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.**

- Authorized JavaScript origins:
  - `https://nearbyig.tech`
  - `https://www.nearbyig.tech` (si el dominio con `www` también sirve)
  - `http://localhost:8081` (Expo dev)
- No hace falta redirect URI: el flujo web usa Google Identity Services y devuelve
  un ID token, no un redirect.

## 3. Android client

**Create credentials → OAuth client ID → Android.**

- Package name: `com.nearbyig.app`
- SHA-1: ver la sección siguiente.

### Qué SHA-1 usar

Hay dos certificados distintos y confundirlos es el error clásico:

| Dónde se prueba | Certificado | Dónde sale el SHA-1 |
|---|---|---|
| APK instalado a mano (sideload) | La key que firma ese APK (debug o upload) | `keytool` o `./gradlew signingReport` |
| APK/AAB que baja de Play | **Play App Signing key** | Play Console → App integrity → App signing key certificate |

Play re-firma el binario: para los usuarios finales, el SHA-1 del upload key **no
sirve**. Si vamos a probar las dos cosas, conviene registrar los dos SHA-1 en el
mismo Android client (Google permite varios por client).

Comandos:

```bash
keytool -list -v -keystore <ruta-al-keystore> -alias <alias> | grep SHA1
```

o, con el proyecto Android ya generado:

```bash
cd demo/expo-demo/android && ./gradlew signingReport
```

## 4. iOS (después)

Cuando encaremos iOS:

- Bundle ID: `com.nearbyig.app`.
- Client ID de tipo iOS.
- `GIDClientID` + URL scheme en `Info.plist`.
- Sign in with Apple: la App Store exige una alternativa si ofrecemos login de
  terceros (guideline 4.8). Se planifica antes del release, no ahora.

## 5. Qué NO hacer

- No crear configuración de Firebase: el gate G5 del repo la rechaza
  (`contract/scripts/gates.mjs`).
- No generar client secret: el flujo es ID token + verificación server-side.
- No commitear el keystore ni el SHA-1 del upload key en el repo.
- No publicar la consent screen todavía: con `Testing` alcanza para la demo.

## 6. Qué pasa cuando me pases los IDs

Yo hago el resto:

- `GOOGLE_CLIENT_IDS` en el entorno del backend (audience aceptada).
- `POST /auth/google`: verifica firma, issuer, audience y exp; upsert por `sub`.
- Sesión JWT propia, onboarding y editor de perfil.
- Botón de Google en web y nativo, detrás de un flag: sin IDs, la app sigue
  entrando por slots como hoy.
