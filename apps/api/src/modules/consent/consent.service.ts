import { isChild, maskEmail, type ParentalConsent } from '@voxa/shared';
import { randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import { learnerProfiles, parentalConsents, users } from '../../db/schema.js';
import { sha256 } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { DELETION_GRACE_DAYS } from '../users/purge.js';
import { consentEmail } from './pages.js';

type ConsentRow = typeof parentalConsents.$inferSelect;

/** The status a learner sees in /v1/me. */
export function consentStatus(
  ageBand: string | null,
  row: ConsentRow | undefined,
): ParentalConsent {
  if (!isChild(ageBand)) return { status: 'not_needed', parentEmail: null };
  if (!row) return { status: 'needed', parentEmail: null };
  return {
    status: row.status as ParentalConsent['status'],
    parentEmail: maskEmail(row.parentEmail),
  };
}

/**
 * Parental consent for children (under 13). The child gives a parent's email; the parent gets
 * a link to a page that explains what Voxa keeps and asks for a yes or no. The same link stays
 * the parent's way to withdraw consent or delete the account later.
 */
export class ConsentService {
  constructor(private readonly deps: Deps) {}

  private async childRow(userId: string) {
    const [row] = await this.deps.db
      .select({ ageBand: learnerProfiles.ageBand, email: users.email, consent: parentalConsents })
      .from(users)
      .innerJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .leftJoin(parentalConsents, eq(parentalConsents.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    return row;
  }

  async statusFor(userId: string): Promise<ParentalConsent> {
    const row = await this.childRow(userId);
    return consentStatus(row?.ageBand ?? null, row?.consent ?? undefined);
  }

  /** Throws unless the learner may talk to the coach. */
  async require(userId: string): Promise<void> {
    const { status } = await this.statusFor(userId);
    if (status === 'not_needed' || status === 'granted') return;
    throw new AppError(
      'PARENTAL_CONSENT_REQUIRED',
      status === 'refused'
        ? 'Your parent has not agreed to Voxa conversations.'
        : 'Ask a parent to say yes first. It only takes a minute.',
      { status },
    );
  }

  /** Sends (or re-sends) the parent's email. */
  async request(userId: string, parentEmail: string, requestId?: string): Promise<ParentalConsent> {
    const { db, env, now, rateLimiter } = this.deps;
    const row = await this.childRow(userId);
    if (!row || !isChild(row.ageBand)) {
      throw new AppError('BAD_REQUEST', 'Only learners under 13 need a parent to agree.');
    }
    if (row.consent?.status === 'granted') return consentStatus(row.ageBand, row.consent);
    if (row.consent?.status === 'refused') {
      throw new AppError('FORBIDDEN', 'Your parent said no. They can change it from their email.');
    }
    const email = parentEmail.trim().toLowerCase();
    if (email === row.email.toLowerCase()) {
      throw new AppError('VALIDATION_FAILED', "Use your parent's email, not yours.", {
        fields: [{ path: 'parentEmail', message: "Use your parent's email" }],
      });
    }
    const limit = await rateLimiter.hit(`consent:${userId}`, 3, 3600);
    if (!limit.allowed) {
      throw new AppError(
        'RATE_LIMITED',
        'We sent it a few times already. Try again later.',
        undefined,
        {
          'Retry-After': String(limit.retryAfterSeconds),
        },
      );
    }

    const token = randomBytes(32).toString('base64url');
    const at = now();
    const [saved] = await db
      .insert(parentalConsents)
      .values({
        id: newId(),
        userId,
        parentEmail: email,
        tokenHash: sha256(token),
        status: 'pending',
        lastSentAt: at,
      })
      .onConflictDoUpdate({
        target: parentalConsents.userId,
        // A new email or a resend: the old link stops working.
        set: {
          parentEmail: email,
          tokenHash: sha256(token),
          lastSentAt: at,
          sentCount: sql`${parentalConsents.sentCount} + 1`,
        },
      })
      .returning();
    await this.deps.sendEmail(
      consentEmail(email, `${env.PUBLIC_API_URL}/parent/consent/${token}`),
      requestId,
    );
    return consentStatus(row.ageBand, saved);
  }

  async byToken(token: string): Promise<ConsentRow> {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new AppError('NOT_FOUND', 'Link not found');
    const [row] = await this.deps.db
      .select()
      .from(parentalConsents)
      .where(eq(parentalConsents.tokenHash, sha256(token)))
      .limit(1);
    if (!row || row.closedByParentAt) throw new AppError('NOT_FOUND', 'Link not found');
    return row;
  }

  async decide(token: string, action: 'approve' | 'refuse' | 'delete'): Promise<ConsentRow> {
    const { db, now } = this.deps;
    const row = await this.byToken(token);
    const at = now();
    if (action === 'delete') {
      await db.transaction(async (tx) => {
        await tx
          .update(parentalConsents)
          .set({ status: 'refused', decidedAt: at, closedByParentAt: at })
          .where(eq(parentalConsents.id, row.id));
        // Backdated past the grace period: the next deletion run removes everything.
        await tx
          .update(users)
          .set({
            status: 'pending_deletion',
            deletionRequestedAt: new Date(at.getTime() - (DELETION_GRACE_DAYS + 1) * 86_400_000),
          })
          .where(eq(users.id, row.userId));
      });
      return { ...row, status: 'refused', closedByParentAt: at };
    }
    const status = action === 'approve' ? 'granted' : 'refused';
    const [updated] = await db
      .update(parentalConsents)
      .set({ status, decidedAt: at })
      .where(eq(parentalConsents.id, row.id))
      .returning();
    return updated ?? row;
  }

  /** Signing in again must not bring back an account a parent deleted. */
  async closedByParent(userId: string): Promise<boolean> {
    const [row] = await this.deps.db
      .select({ at: parentalConsents.closedByParentAt })
      .from(parentalConsents)
      .where(eq(parentalConsents.userId, userId))
      .limit(1);
    return !!row?.at;
  }
}
