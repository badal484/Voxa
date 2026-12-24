import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AuthResponse, DeviceInfo, TokenPair } from '@voxa/shared';
import type { Deps } from '../../container.js';
import {
  authIdentities,
  parentalConsents,
  learnerProfiles,
  otpCodes,
  refreshTokens,
  users,
} from '../../db/schema.js';
import { hmac, opaqueToken, safeEqualHex, sha256, sixDigitCode } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { otpEmail } from '../../infra/mailer.js';
import type { AccessTokens } from './tokens.js';

/** Limits for asking for codes, on top of the per-IP route limit. */
const OTP_PER_EMAIL_PER_HOUR = 5;

/** An account a parent deleted stays deleted: signing in can't cancel it. */
async function refuseIfClosedByParent(
  db: Pick<Deps['db'], 'select'>,
  userId: string,
): Promise<void> {
  const [row] = await db
    .select({ at: parentalConsents.closedByParentAt })
    .from(parentalConsents)
    .where(eq(parentalConsents.userId, userId))
    .limit(1);
  if (row?.at) throw new AppError('ACCOUNT_DISABLED', 'A parent deleted this account.');
}

export class AuthService {
  constructor(
    private readonly deps: Deps,
    private readonly tokens: AccessTokens,
  ) {}

  private codeHash(email: string, code: string): string {
    return hmac(this.deps.env.OTP_SECRET, `${email}:${code}`);
  }

  /** Create and send a sign-in code. Always answers the same way, whether or not the email has an account. */
  async requestOtp(
    email: string,
    requestId?: string,
  ): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
    const { env, rateLimiter, db, now } = this.deps;

    const cooldown = env.OTP_RESEND_COOLDOWN_SECONDS;
    if (cooldown > 0) {
      const gate = await rateLimiter.hit(`otp:cooldown:${email}`, 1, cooldown);
      if (!gate.allowed) {
        throw new AppError(
          'RATE_LIMITED',
          `Please wait ${gate.retryAfterSeconds} seconds before asking for a new code.`,
          {
            retryAfterSeconds: gate.retryAfterSeconds,
          },
          { 'Retry-After': String(gate.retryAfterSeconds) },
        );
      }
    }
    const hourly = await rateLimiter.hit(`otp:email:${email}`, OTP_PER_EMAIL_PER_HOUR, 3600);
    if (!hourly.allowed) {
      throw new AppError(
        'RATE_LIMITED',
        'Too many codes requested. Please try again later.',
        {
          retryAfterSeconds: hourly.retryAfterSeconds,
        },
        { 'Retry-After': String(hourly.retryAfterSeconds) },
      );
    }

    // The store review account signs in with a fixed code; its mailbox may not exist.
    const review = env.REVIEW_ACCOUNT_CODE !== undefined && email === env.REVIEW_ACCOUNT_EMAIL;
    const code = review ? env.REVIEW_ACCOUNT_CODE! : sixDigitCode();
    const createdAt = now();
    await db.transaction(async (tx) => {
      // Only the newest code works: retire any earlier unused ones.
      await tx
        .update(otpCodes)
        .set({ consumedAt: createdAt })
        .where(and(eq(otpCodes.email, email), isNull(otpCodes.consumedAt)));
      await tx.insert(otpCodes).values({
        id: newId(),
        email,
        codeHash: this.codeHash(email, code),
        expiresAt: new Date(createdAt.getTime() + env.OTP_TTL_SECONDS * 1000),
        createdAt,
      });
    });

    if (review) {
      this.deps.logger.warn({ requestId }, 'review account asked for a sign-in code');
    } else {
      await this.deps.sendEmail(
        otpEmail(email, code, Math.round(env.OTP_TTL_SECONDS / 60)),
        requestId,
      );
    }
    return { expiresInSeconds: env.OTP_TTL_SECONDS, resendAfterSeconds: cooldown };
  }

  async verifyOtp(email: string, code: string, device?: DeviceInfo): Promise<AuthResponse> {
    const { db, env, now } = this.deps;
    const at = now();

    const [otp] = await db
      .select()
      .from(otpCodes)
      .where(and(eq(otpCodes.email, email), isNull(otpCodes.consumedAt)))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);

    if (!otp)
      throw new AppError(
        'OTP_INVALID',
        'That code is not right. Check the latest email or ask for a new code.',
      );
    if (otp.expiresAt <= at)
      throw new AppError('OTP_EXPIRED', 'That code has expired. Ask for a new one.');
    if (otp.attempts >= env.OTP_MAX_ATTEMPTS)
      throw new AppError('OTP_TOO_MANY_ATTEMPTS', 'Too many wrong tries. Ask for a new code.');

    if (!safeEqualHex(otp.codeHash, this.codeHash(email, code))) {
      const [updated] = await db
        .update(otpCodes)
        .set({ attempts: sql`${otpCodes.attempts} + 1` })
        .where(eq(otpCodes.id, otp.id))
        .returning({ attempts: otpCodes.attempts });
      const left = env.OTP_MAX_ATTEMPTS - (updated?.attempts ?? env.OTP_MAX_ATTEMPTS);
      if (left <= 0)
        throw new AppError('OTP_TOO_MANY_ATTEMPTS', 'Too many wrong tries. Ask for a new code.');
      throw new AppError('OTP_INVALID', 'That code is not right.', { attemptsLeft: left });
    }

    // Consume atomically so the same code can't sign in twice (e.g. a double tap).
    const consumed = await db
      .update(otpCodes)
      .set({ consumedAt: at })
      .where(and(eq(otpCodes.id, otp.id), isNull(otpCodes.consumedAt), gt(otpCodes.expiresAt, at)))
      .returning({ id: otpCodes.id });
    if (consumed.length === 0)
      throw new AppError('OTP_INVALID', 'That code was already used. Ask for a new one.');

    const { userId, isNewUser } = await this.findOrCreateEmailUser(email);
    const pair = await this.issueTokens(userId, newId(), device);
    return { ...pair, isNewUser };
  }

  /**
   * Google sign-in. The same person gets the same account however they sign in: a Google
   * account already linked wins; otherwise a verified Google email joins the account with that
   * email (or creates one).
   */
  async signInWithGoogle(idToken: string, device?: DeviceInfo): Promise<AuthResponse> {
    const { db, googleVerifier } = this.deps;
    const pending = googleVerifier.verify(idToken);
    if (!pending) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Google sign-in is not available yet. Use your email.',
      );
    }
    const google = await pending.catch(() => {
      throw new AppError('UNAUTHENTICATED', 'Google sign-in did not work. Please try again.');
    });

    const [linked] = await db
      .select({ userId: authIdentities.userId, status: users.status })
      .from(authIdentities)
      .innerJoin(users, eq(users.id, authIdentities.userId))
      .where(and(eq(authIdentities.provider, 'google'), eq(authIdentities.subject, google.subject)))
      .limit(1);
    if (linked) {
      if (linked.status === 'disabled')
        throw new AppError('ACCOUNT_DISABLED', 'This account is disabled. Contact support.');
      if (linked.status === 'pending_deletion') {
        await refuseIfClosedByParent(db, linked.userId);
        await db
          .update(users)
          .set({ status: 'active', deletionRequestedAt: null })
          .where(eq(users.id, linked.userId));
      }
      const pair = await this.issueTokens(linked.userId, newId(), device);
      return { ...pair, isNewUser: false };
    }

    // Joining an account by email is only safe when Google has checked the address.
    if (!google.emailVerified) {
      throw new AppError(
        'UNAUTHENTICATED',
        'Your Google account email is not verified. Verify it with Google, or use your email.',
      );
    }
    const { userId, isNewUser } = await this.findOrCreateEmailUser(google.email);
    await db
      .insert(authIdentities)
      .values({ id: newId(), userId, provider: 'google', subject: google.subject })
      .onConflictDoNothing();
    if (isNewUser && google.givenName?.trim()) {
      await db
        .update(learnerProfiles)
        .set({ displayName: google.givenName.trim().slice(0, 60) })
        .where(eq(learnerProfiles.userId, userId));
    }
    const pair = await this.issueTokens(userId, newId(), device);
    return { ...pair, isNewUser };
  }

  private async findOrCreateEmailUser(
    email: string,
  ): Promise<{ userId: string; isNewUser: boolean }> {
    const { db } = this.deps;
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id, status: users.status })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (existing) {
        if (existing.status === 'disabled')
          throw new AppError('ACCOUNT_DISABLED', 'This account is disabled. Contact support.');
        if (existing.status === 'pending_deletion') {
          await refuseIfClosedByParent(tx, existing.id);
          // Signing in during the 30-day grace period cancels the deletion.
          await tx
            .update(users)
            .set({ status: 'active', deletionRequestedAt: null })
            .where(eq(users.id, existing.id));
        }
        await tx
          .insert(authIdentities)
          .values({ id: newId(), userId: existing.id, provider: 'email', subject: email })
          .onConflictDoNothing();
        return { userId: existing.id, isNewUser: false };
      }

      const userId = newId();
      // ON CONFLICT guards the race where two verifies for a new email run at once.
      const inserted = await tx
        .insert(users)
        .values({ id: userId, email })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (inserted.length === 0) {
        const [row] = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`);
        if (!row) throw new AppError('INTERNAL', 'Could not create account');
        return { userId: row.id, isNewUser: false };
      }
      await tx
        .insert(authIdentities)
        .values({ id: newId(), userId, provider: 'email', subject: email });
      await tx.insert(learnerProfiles).values({ userId });
      return { userId, isNewUser: true };
    });
  }

  private async issueTokens(
    userId: string,
    familyId: string,
    device?: DeviceInfo,
  ): Promise<TokenPair> {
    const { db, env, now } = this.deps;
    const at = now();
    const refresh = opaqueToken();
    const refreshExpiresAt = new Date(at.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    await db.insert(refreshTokens).values({
      id: newId(),
      userId,
      familyId,
      tokenHash: sha256(refresh),
      expiresAt: refreshExpiresAt,
      platform: device?.platform ?? null,
      appVersion: device?.appVersion ?? null,
      deviceName: device?.deviceName ?? null,
      createdAt: at,
    });
    const access = await this.tokens.sign({ userId, familyId }, at);
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh,
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    };
  }

  /** Swap a refresh token for a new pair. Reusing an old token revokes the whole family (theft detection). */
  async refresh(token: string): Promise<TokenPair> {
    const { db, now } = this.deps;
    const at = now();
    const hash = sha256(token);

    const [row] = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash))
      .limit(1);
    if (!row) throw new AppError('REFRESH_TOKEN_INVALID', 'Please sign in again');

    if (row.revokedAt) throw new AppError('REFRESH_TOKEN_INVALID', 'Please sign in again');
    if (row.usedAt) {
      await this.revokeFamily(row.familyId, at);
      this.deps.logger.warn(
        { userId: row.userId, familyId: row.familyId },
        'refresh token reuse detected',
      );
      throw new AppError('REFRESH_TOKEN_REUSED', 'For your safety, please sign in again');
    }
    if (row.expiresAt <= at) throw new AppError('REFRESH_TOKEN_INVALID', 'Please sign in again');

    const [user] = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.id, row.userId));
    if (!user || user.status !== 'active')
      throw new AppError('ACCOUNT_DISABLED', 'This account is not active');

    // Mark used only if nobody else did first: a concurrent refresh with the same token counts as reuse.
    const claimed = await db
      .update(refreshTokens)
      .set({ usedAt: at })
      .where(
        and(
          eq(refreshTokens.id, row.id),
          isNull(refreshTokens.usedAt),
          isNull(refreshTokens.revokedAt),
        ),
      )
      .returning({ id: refreshTokens.id });
    if (claimed.length === 0) {
      await this.revokeFamily(row.familyId, at);
      throw new AppError('REFRESH_TOKEN_REUSED', 'For your safety, please sign in again');
    }

    await db.update(users).set({ lastSeenAt: at }).where(eq(users.id, row.userId));
    return this.issueTokens(row.userId, row.familyId, {
      platform: (row.platform as DeviceInfo['platform']) ?? 'web',
      ...(row.appVersion ? { appVersion: row.appVersion } : {}),
      ...(row.deviceName ? { deviceName: row.deviceName } : {}),
    });
  }

  /** Sign out this device: revoke the token's family. Unknown tokens are ignored (sign-out always succeeds). */
  async logout(token: string, userId: string): Promise<void> {
    const { db, now } = this.deps;
    const [row] = await db
      .select({ familyId: refreshTokens.familyId, userId: refreshTokens.userId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, sha256(token)))
      .limit(1);
    if (row && row.userId === userId) await this.revokeFamily(row.familyId, now());
  }

  async revokeAllForUser(userId: string): Promise<void> {
    const { db, now } = this.deps;
    await db
      .update(refreshTokens)
      .set({ revokedAt: now() })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }

  private async revokeFamily(familyId: string, at: Date): Promise<void> {
    await this.deps.db
      .update(refreshTokens)
      .set({ revokedAt: at })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }
}
