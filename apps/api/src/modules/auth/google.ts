import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface GoogleIdentity {
  /** Google's stable account id. */
  subject: string;
  email: string;
  emailVerified: boolean;
  givenName: string | null;
}

/** Checks a Google ID token (Google's keys in production, a fake in tests). */
export interface GoogleTokenVerifier {
  /** Null when sign-in with Google is not configured on this server. */
  verify(idToken: string): Promise<GoogleIdentity> | null;
}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export class GoogleJwtVerifier implements GoogleTokenVerifier {
  private readonly keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

  /** `clientIds`: the OAuth client ids the app signs in with (the web client id on Android and iOS). */
  constructor(private readonly clientIds: readonly string[]) {}

  verify(idToken: string): Promise<GoogleIdentity> | null {
    if (this.clientIds.length === 0) return null;
    return (async () => {
      const { payload } = await jwtVerify(idToken, this.keys, {
        issuer: GOOGLE_ISSUERS,
        audience: [...this.clientIds],
        clockTolerance: 30,
      });
      if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
        throw new Error('Google token without a subject or email');
      }
      return {
        subject: payload.sub,
        email: payload.email.trim().toLowerCase(),
        emailVerified: payload.email_verified === true || payload.email_verified === 'true',
        givenName: typeof payload.given_name === 'string' ? payload.given_name : null,
      };
    })();
  }
}
