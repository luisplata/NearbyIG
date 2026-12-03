import { GoogleSignin } from '@react-native-google-signin/google-signin';

/**
 * Google Sign-In nativo (Android). Devuelve el `idToken` de Google para
 * mandarlo al backend igual que la web.
 *
 * `webClientId` es el **web client ID** (el ID token sale con esa audience), no
 * el Android client ID: Google matchea el client Android por package + SHA-1.
 */
export async function signInWithGoogle(webClientId: string): Promise<string> {
  GoogleSignin.configure({ webClientId, offlineAccess: false });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  const response = await GoogleSignin.signIn();
  if (response.type !== 'success') {
    throw new Error('SignInCancelled');
  }

  const idToken = response.data.idToken ?? (await GoogleSignin.getTokens()).idToken;
  if (idToken === '') {
    throw new Error('SinIdToken');
  }
  return idToken;
}
