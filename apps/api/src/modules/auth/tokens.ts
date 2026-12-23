import { errors, jwtVerify, SignJWT } from 'jose';
import type { Env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';

const ISSUER = 'voxa';
const AUDIENCE = 'voxa-app';

export interface AccessClaims {
  userId: string;
  familyId: string;
}

export class AccessTokens {
  private readonly key: Uint8Array;
  constructor(
    private readonly env: Pick<Env, 'JWT_SECRET' | 'JWT_KEY_ID' | 'ACCESS_TOKEN_TTL_SECONDS'>,
  ) {
    this.key = new TextEncoder().encode(env.JWT_SECRET);
  }

  async sign(claims: AccessClaims, now: Date): Promise<{ token: string; expiresAt: Date }> {
    const iat = Math.floor(now.getTime() / 1000);
    const exp = iat + this.env.ACCESS_TOKEN_TTL_SECONDS;
    const token = await new SignJWT({ fam: claims.familyId })
      .setProtectedHeader({ alg: 'HS256', kid: this.env.JWT_KEY_ID, typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(this.key);
    return { token, expiresAt: new Date(exp * 1000) };
  }

  async verify(token: string, now: Date): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
        currentDate: now,
      });
      if (typeof payload.sub !== 'string' || typeof payload.fam !== 'string')
        throw new Error('bad claims');
      return { userId: payload.sub, familyId: payload.fam };
    } catch (err) {
      if (err instanceof errors.JWTExpired)
        throw new AppError('TOKEN_EXPIRED', 'Your session expired');
      throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    }
  }
}
