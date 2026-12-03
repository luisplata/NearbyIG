/**
 * Versión web: el login con Google se hace con Google Identity Services en el
 * `GoogleAuthScreen`, no por acá. Este módulo existe para que `.native.ts` tenga
 * su espejo y Metro resuelva el archivo correcto por plataforma.
 */
export async function signInWithGoogle(_webClientId: string): Promise<string> {
  throw new Error('Google Sign-In nativo no está disponible en la web.');
}
