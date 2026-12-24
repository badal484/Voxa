import {
  permissionsFor,
  type AdminMe,
  type AdminPermission,
  type AdminRole,
  type AdminSessionResponse,
} from '@voxa/shared';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import type { Deps } from '../../container.js';
import { adminAuditLog, adminSessions, adminUsers, otpCodes } from '../../db/schema.js';
import { hmac, opaqueToken, safeEqualHex, sha256, sixDigitCode } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { decryptSecret, encryptSecret, newTotpSecret, otpauthUri, verifyTotp } from './totp.js';

/** Codes for admins live in the learner code table under a prefix that no email can have. */
const otpKey = (email: string) => `admin:${email.toLowerCase()}`;
const OTP_TTL_SECONDS = 600;
const OTP_MAX_ATTEMPTS = 5;

export interface AdminContext {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  sessionId: string;
  ip: string | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AdminContext;
  }
}

export interface AuditEntry {
  action: string;
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}

export class AdminAuthService {
  constructor(
    private readonly deps: Pick<
      Deps,
      'db' | 'env' | 'now' | 'rateLimiter' | 'sendEmail' | 'logger'
    >,
  ) {}

  private codeHash(email: string, code: string) {
    return hmac(this.deps.env.OTP_SECRET, `${otpKey(email)}:${code}`);
  }

  private async limit(key: string, max: number, windowSeconds: number) {
    const r = await this.deps.rateLimiter.hit(key, max, windowSeconds);
    if (!r.allowed) {
      throw new AppError('RATE_LIMITED', 'Too many tries. Please wait.', undefined, {
        'Retry-After': String(r.retryAfterSeconds),
      });
    }
  }

  /** Same answer whether or not the address belongs to an admin. */
  async requestCode(email: string, ip: string | null): Promise<void> {
    const { db, now, sendEmail } = this.deps;
    await this.limit(`admin:otp:ip:${ip ?? 'none'}`, 10, 3600);
    await this.limit(`admin:otp:email:${email.toLowerCase()}`, 5, 3600);
    const [admin] = await db
      .select({ id: adminUsers.id, status: adminUsers.status })
      .from(adminUsers)
      .where(sql`lower(${adminUsers.email}) = ${email.toLowerCase()}`);
    if (!admin || admin.status !== 'active') {
      this.deps.logger.warn({ ip }, 'admin code requested for an unknown or disabled address');
      return;
    }
    const code = sixDigitCode();
    const at = now();
    await db.transaction(async (tx) => {
      await tx
        .update(otpCodes)
        .set({ consumedAt: at })
        .where(and(eq(otpCodes.email, otpKey(email)), isNull(otpCodes.consumedAt)));
      await tx.insert(otpCodes).values({
        id: newId(),
        email: otpKey(email),
        codeHash: this.codeHash(email, code),
        expiresAt: new Date(at.getTime() + OTP_TTL_SECONDS * 1000),
        createdAt: at,
      });
    });
    await sendEmail({
      to: email,
      subject: `${code} is your Voxa Admin code`,
      text: `Your Voxa Admin sign-in code is ${code}. It works for 10 minutes.\n\nIf you didn't ask for it, tell the team right away.`,
      html: `<p>Your Voxa Admin sign-in code is <b>${code}</b>. It works for 10 minutes.</p><p>If you didn't ask for it, tell the team right away.</p>`,
    });
  }

  /** Step 1 of 2. Returns a session that can only enrol or check the authenticator code. */
  async verifyCode(
    email: string,
    code: string,
    client: { ip: string | null; userAgent: string | null },
  ): Promise<AdminSessionResponse> {
    const { db, now } = this.deps;
    const at = now();
    const wrong = () => new AppError('OTP_INVALID', 'That code is not right, or it has expired.');
    const [otp] = await db
      .select()
      .from(otpCodes)
      .where(and(eq(otpCodes.email, otpKey(email)), isNull(otpCodes.consumedAt)))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);
    if (!otp || otp.expiresAt <= at || otp.attempts >= OTP_MAX_ATTEMPTS) throw wrong();
    if (!safeEqualHex(otp.codeHash, this.codeHash(email, code))) {
      await db
        .update(otpCodes)
        .set({ attempts: sql`${otpCodes.attempts} + 1` })
        .where(eq(otpCodes.id, otp.id));
      throw wrong();
    }
    const consumed = await db
      .update(otpCodes)
      .set({ consumedAt: at })
      .where(and(eq(otpCodes.id, otp.id), isNull(otpCodes.consumedAt)))
      .returning({ id: otpCodes.id });
    if (consumed.length === 0) throw wrong();

    const [admin] = await db
      .select()
      .from(adminUsers)
      .where(sql`lower(${adminUsers.email}) = ${email.toLowerCase()}`);
    if (!admin || admin.status !== 'active') throw wrong();

    const token = opaqueToken();
    const expiresAt = new Date(at.getTime() + this.deps.env.ADMIN_SESSION_MAX_HOURS * 3_600_000);
    await db.insert(adminSessions).values({
      id: newId(),
      adminId: admin.id,
      tokenHash: sha256(token),
      stage: 'pending_totp',
      ip: client.ip,
      userAgent: client.userAgent?.slice(0, 300) ?? null,
      lastSeenAt: at,
      expiresAt,
    });
    return {
      token,
      next: admin.totpEnabledAt ? 'verify_totp' : 'enrol_totp',
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** First sign-in: create the authenticator secret (shown once as a QR code). */
  async enrolTotp(admin: AdminContext): Promise<{ secret: string; otpauthUri: string }> {
    const { db, env } = this.deps;
    const [row] = await db.select().from(adminUsers).where(eq(adminUsers.id, admin.id));
    if (!row) throw new AppError('UNAUTHENTICATED', 'Sign in again');
    if (row.totpEnabledAt) throw new AppError('CONFLICT', 'An authenticator is already set up');
    const secret = newTotpSecret();
    await db
      .update(adminUsers)
      .set({ totpSecret: encryptSecret(secret, env.ADMIN_ENCRYPTION_KEY), totpLastStep: null })
      .where(eq(adminUsers.id, admin.id));
    return { secret, otpauthUri: otpauthUri(secret, row.email) };
  }

  /** Step 2 of 2: the authenticator code turns the session into a full one. */
  async verifyTotpCode(
    admin: AdminContext,
    code: string,
  ): Promise<AdminSessionResponse & { me: AdminMe }> {
    const { db, env, now } = this.deps;
    const at = now();
    await this.limit(`admin:totp:${admin.id}`, 10, 900);
    const [row] = await db.select().from(adminUsers).where(eq(adminUsers.id, admin.id));
    if (!row?.totpSecret) throw new AppError('TOTP_REQUIRED', 'Set up your authenticator first');
    const step = verifyTotp(decryptSecret(row.totpSecret, env.ADMIN_ENCRYPTION_KEY), code, at);
    if (step === null || (row.totpLastStep !== null && step <= row.totpLastStep)) {
      throw new AppError(
        'TOTP_INVALID',
        'That authenticator code is not right. Wait for the next one.',
      );
    }
    const [session] = await db
      .update(adminSessions)
      .set({ stage: 'active', lastSeenAt: at })
      .where(eq(adminSessions.id, admin.sessionId))
      .returning();
    await db
      .update(adminUsers)
      .set({ totpLastStep: step, totpEnabledAt: row.totpEnabledAt ?? at, lastLoginAt: at })
      .where(eq(adminUsers.id, admin.id));
    await this.audit(admin, { action: row.totpEnabledAt ? 'auth.sign_in' : 'auth.totp_enrolled' });
    return {
      token: '',
      next: 'done',
      expiresAt: session!.expiresAt.toISOString(),
      me: this.me(admin),
    };
  }

  async logout(admin: AdminContext) {
    await this.deps.db
      .update(adminSessions)
      .set({ revokedAt: this.deps.now() })
      .where(eq(adminSessions.id, admin.sessionId));
    await this.audit(admin, { action: 'auth.sign_out' });
  }

  me(admin: AdminContext): AdminMe {
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      permissions: [...permissionsFor(admin.role)],
    };
  }

  /**
   * Bearer session check. `stage` is the least a route accepts: the two sign-in steps take a
   * pending session; everything else needs a full one. Idle sessions expire after 30 minutes.
   */
  authenticate(stage: 'pending_totp' | 'active' = 'active'): RequestHandler {
    return async (req, _res, next) => {
      try {
        const { db, now, env } = this.deps;
        const at = now();
        const header = req.get('authorization') ?? '';
        const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
        if (!token) throw new AppError('UNAUTHENTICATED', 'Sign in to the admin panel');
        const idleSince = new Date(at.getTime() - env.ADMIN_SESSION_IDLE_MINUTES * 60_000);
        const [row] = await db
          .select({ s: adminSessions, a: adminUsers })
          .from(adminSessions)
          .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
          .where(
            and(
              eq(adminSessions.tokenHash, sha256(token)),
              isNull(adminSessions.revokedAt),
              gt(adminSessions.expiresAt, at),
              gt(adminSessions.lastSeenAt, idleSince),
            ),
          );
        if (!row || row.a.status !== 'active') {
          throw new AppError('UNAUTHENTICATED', 'Your admin session has ended. Sign in again.');
        }
        if (stage === 'active' && row.s.stage !== 'active') {
          throw new AppError('TOTP_REQUIRED', 'Enter your authenticator code first');
        }
        if (stage === 'pending_totp' && row.s.stage !== 'pending_totp') {
          throw new AppError('CONFLICT', 'Already signed in');
        }
        await db
          .update(adminSessions)
          .set({ lastSeenAt: at })
          .where(eq(adminSessions.id, row.s.id));
        req.admin = {
          id: row.a.id,
          email: row.a.email,
          name: row.a.name,
          role: row.a.role as AdminRole,
          sessionId: row.s.id,
          ip: req.ip ?? null,
        };
        next();
      } catch (err) {
        next(err);
      }
    };
  }

  async audit(
    admin: AdminContext | null,
    e: AuditEntry,
    db: Pick<Deps['db'], 'insert'> = this.deps.db,
  ) {
    await db.insert(adminAuditLog).values({
      id: newId(),
      adminId: admin?.id ?? null,
      action: e.action,
      targetType: e.targetType ?? null,
      targetId: e.targetId ?? null,
      before: (e.before ?? null) as object | null,
      after: (e.after ?? null) as object | null,
      reason: e.reason ?? null,
      ip: admin?.ip ?? null,
      createdAt: this.deps.now(),
    });
  }
}

/** Every admin route names the permission it needs. */
export function can(permission: AdminPermission): RequestHandler {
  return (req, _res, next) => {
    const admin = req.admin;
    if (!admin) return next(new AppError('UNAUTHENTICATED', 'Sign in to the admin panel'));
    if (!permissionsFor(admin.role).includes(permission)) {
      return next(new AppError('FORBIDDEN', `You need the ${permission} permission`));
    }
    next();
  };
}

export function requireAdmin(req: { admin?: AdminContext }): AdminContext {
  if (!req.admin) throw new AppError('UNAUTHENTICATED', 'Sign in to the admin panel');
  return req.admin;
}

/** pr***@gmail.com */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
}
