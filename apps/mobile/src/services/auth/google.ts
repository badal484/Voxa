import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { config } from '../../config';

/** Off until the OAuth client ids are in `config.google` (then the button appears). */
export const googleAvailable = () => config.google.webClientId.length > 0;

let configured = false;
function configure() {
  if (configured) return;
  GoogleSignin.configure({
    // The ID token's audience: the API checks it against GOOGLE_CLIENT_IDS.
    webClientId: config.google.webClientId,
    ...(config.google.iosClientId ? { iosClientId: config.google.iosClientId } : {}),
    scopes: ['email', 'profile'],
  });
  configured = true;
}

/** Shows Google's account picker. Null when the learner backs out. */
export async function googleIdToken(): Promise<string | null> {
  configure();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') return null;
    if (!res.data.idToken) throw new Error('Google did not return an ID token');
    return res.data.idToken;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === statusCodes.IN_PROGRESS) return null;
    throw err;
  }
}

/** So the next Google sign-in shows the account picker again. */
export async function signOutGoogle(): Promise<void> {
  if (!googleAvailable()) return;
  configure();
  await GoogleSignin.signOut().catch(() => undefined);
}
