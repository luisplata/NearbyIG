/**
 * Copy de preferencias y del perfil propio.
 *
 * Mismo motivo que `liveCopy` / `mapCopy` / `pingsCopy`: el catálogo compartido
 * alimenta el `datasetId` del artefacto congelado. La restauración de
 * preferencias es de la app Expo, no del artefacto mock.
 */
import { copyText, defineCopy } from '../i18n/copy';

export const prefsCopy = defineCopy({
  es: {
    reset: 'Restablecer preferencias',
    resetHint:
      'Vuelve radio y filtros a los valores de fábrica. No cambia tu zona ni tu sesión.',

    soundsLabel: 'Sonidos',
    soundsHint:
      'Un tono corto para ping, match y mensaje. Se activan con el primer toque en la pantalla.',
    soundsBlocked: 'Tocá la pantalla para activar los sonidos.',

    selfLive: 'perfil de la sesión',
    selfFallback: 'Perfil del dataset: la API todavía no devolvió tu perfil de la sesión.',
    selfGuest: 'Sesión de invitado: no hay perfil propio en el catálogo.',

    // Onboarding / edición del perfil propio.
    onboardingTitle: 'Completá tu perfil',
    onboardingEditTitle: 'Editar perfil',
    onboardingSubtitle:
      'Dos campos son los importantes: qué buscás y qué ofrecés. Eso es lo que ve alguien cuando estás cerca.',
    fieldName: 'Nombre',
    fieldGender: 'Género',
    fieldSeeks: 'Busco (hasta 3)',
    fieldOffers: 'Ofrezco (hasta 3)',
    fieldStatus: 'Estado (opcional)',
    fieldBio: 'Bio (opcional)',
    fieldInstagram: 'Instagram (opcional)',
    placeholderName: 'Cómo te llamás',
    placeholderStatus: 'Ej: trabajando en un café',
    placeholderBio: 'Contá algo de vos',
    placeholderInstagram: 'tu.usuario',
    a11yName: 'Nombre',
    a11yStatus: 'Estado',
    a11yBio: 'Bio',
    a11yInstagram: 'Instagram',
    saving: 'Guardando…',
    saveChanges: 'Guardar cambios',
    publishProfile: 'Publicar mi perfil',
    cancel: 'Cancelar',
    onboardingHint: 'Hasta que publiques, tu perfil no aparece en el radar de los demás.',
    editHint: 'Los cambios se ven en tu tarjeta y en el radar.',

    // Foto del perfil propio.
    photoUploading: 'Subiendo…',
    changePhoto: 'Cambiar foto',
    photoUploadFailed: 'No se pudo subir la foto.',
    photoPickFailed: 'No se pudo elegir la foto.',

    // Cuenta real en Ajustes.
    accountRealNote: 'Tu cuenta es real: la sesión y el perfil se guardan en el servidor.',
    logout: 'Cerrar sesión',
    deleteConfirm: '¿Eliminar tu cuenta y tu perfil? Esta acción no se puede deshacer.',
    delete: 'Eliminar',
    deleteAccount: 'Eliminar mi cuenta',
    errorValidation: 'Revisá los datos: hay algo que el servidor no aceptó.',
    errorProfileSave: 'No pudimos guardar tu perfil. Probá de nuevo.',
    errorAccountDelete: 'No pudimos eliminar tu cuenta. Probá de nuevo.',
  },
  en: {
    reset: 'Reset preferences',
    resetHint:
      'Restores radius and filters to factory values. It does not change your zone or session.',

    soundsLabel: 'Sounds',
    soundsHint:
      'A short tone for ping, match and message. They turn on with the first tap on the screen.',
    soundsBlocked: 'Tap the screen to turn on sounds.',

    selfLive: 'session profile',
    selfFallback: 'Dataset profile: the API has not returned your session profile yet.',
    selfGuest: 'Guest session: there is no profile of your own in the catalog.',

    onboardingTitle: 'Complete your profile',
    onboardingEditTitle: 'Edit profile',
    onboardingSubtitle:
      'Two fields matter: what you are looking for and what you offer. That is what someone sees when you are nearby.',
    fieldName: 'Name',
    fieldGender: 'Gender',
    fieldSeeks: 'Looking for (up to 3)',
    fieldOffers: 'Offering (up to 3)',
    fieldStatus: 'Status (optional)',
    fieldBio: 'Bio (optional)',
    fieldInstagram: 'Instagram (optional)',
    placeholderName: 'What is your name',
    placeholderStatus: 'E.g. working at a café',
    placeholderBio: 'Tell something about yourself',
    placeholderInstagram: 'your.username',
    a11yName: 'Name',
    a11yStatus: 'Status',
    a11yBio: 'Bio',
    a11yInstagram: 'Instagram',
    saving: 'Saving…',
    saveChanges: 'Save changes',
    publishProfile: 'Publish my profile',
    cancel: 'Cancel',
    onboardingHint: 'Until you publish, your profile does not appear in other people’s radar.',
    editHint: 'Changes show on your card and on the radar.',

    photoUploading: 'Uploading…',
    changePhoto: 'Change photo',
    photoUploadFailed: 'Could not upload the photo.',
    photoPickFailed: 'Could not pick the photo.',

    accountRealNote: 'Your account is real: the session and profile are stored on the server.',
    logout: 'Sign out',
    deleteConfirm: 'Delete your account and profile? This cannot be undone.',
    delete: 'Delete',
    deleteAccount: 'Delete my account',
    errorValidation: 'Check your input: the server rejected something.',
    errorProfileSave: 'We could not save your profile. Try again.',
    errorAccountDelete: 'We could not delete your account. Try again.',
  },
});

export type PrefsCopyKey = keyof typeof prefsCopy.es;

/** Texto de preferencias: locale activo → ES → `[key]`. */
export const prefsText = copyText(prefsCopy);
