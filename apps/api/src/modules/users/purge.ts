import { and, eq, lt } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import { otpCodes, users, webhookEvents } from '../../db/schema.js';

/** How long a deleted account can still be restored by signing in. Matches the app's promise. */
export const DELETION_GRACE_DAYS = 30;
const BATCH = 100;

/**
 * Deletes accounts whose grace period has ended: the learner row and, through cascading foreign
 * keys, everything that belongs to it (profile, conversations, notebook, memories, notifications,
 * help requests...). Also removes the copies with no foreign key (store webhooks, sign-in codes)
 * and, with a secret key, the learner's record at RevenueCat. If RevenueCat can't be reached the
 * account waits for the next run, so nothing is left behind there.
 */
export async function purgeDeletedAccounts(
  deps: Pick<Deps, 'db' | 'env' | 'now' | 'logger'>,
  fetchImpl: typeof fetch = fetch,
): Promise<{ deleted: number; waiting: number }> {
  const { db, env, logger } = deps;
  const cutoff = new Date(deps.now().getTime() - DELETION_GRACE_DAYS * 86_400_000);
  const due = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(eq(users.status, 'pending_deletion'), lt(users.deletionRequestedAt, cutoff)))
    .limit(BATCH);

  let deleted = 0;
  let waiting = 0;
  for (const u of due) {
    if (env.REVENUECAT_SECRET_KEY) {
      try {
        const res = await fetchImpl(
          `${env.REVENUECAT_API_URL}/v1/subscribers/${encodeURIComponent(u.id)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${env.REVENUECAT_SECRET_KEY}` },
            signal: AbortSignal.timeout(8_000),
          },
        );
        if (!res.ok && res.status !== 404) throw new Error(`RevenueCat ${res.status}`);
      } catch (err) {
        waiting++;
        logger.error({ err, userId: u.id }, 'account deletion waiting: RevenueCat failed');
        continue;
      }
    }
    await db.transaction(async (tx) => {
      await tx.delete(webhookEvents).where(eq(webhookEvents.userId, u.id));
      await tx.delete(otpCodes).where(eq(otpCodes.email, u.email));
      // Re-checked here: a sign-in during this run cancels the deletion.
      const gone = await tx
        .delete(users)
        .where(and(eq(users.id, u.id), eq(users.status, 'pending_deletion')))
        .returning({ id: users.id });
      deleted += gone.length;
    });
  }
  if (due.length) logger.info({ deleted, waiting }, 'deleted accounts past their grace period');
  return { deleted, waiting };
}
