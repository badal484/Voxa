import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  assessments,
  authIdentities,
  cancelFeedback,
  coachMemories,
  conversationSessions,
  corrections,
  deviceTokens,
  entitlementGrants,
  learnerProfiles,
  learnerSkills,
  notebookCards,
  notificationPreferences,
  notifications,
  parentalConsents,
  promoCodes,
  promoRedemptions,
  skillEvidence,
  streakFreezes,
  subscriptions,
  supportMessages,
  supportTickets,
  userOffers,
  users,
} from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';

export const EXPORT_FORMAT = 'voxa-data-export-1';

/** Columns that are never exported: our own row keys repeated everywhere, secrets that would let
 * someone act as the learner, and who on the team did what (staff identities). */
const DROP = new Set(['userId', 'token', 'tokenHash', 'grantedByAdminId', 'assigneeId', 'adminId']);

function clean<T extends Record<string, unknown>>(rows: T[]): Record<string, unknown>[] {
  return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !DROP.has(k))));
}

/** Everything Voxa holds about one learner, as one JSON document (the right of access). Sign-in
 * codes and refresh tokens are left out (they are secrets), as are the team's internal notes on
 * help requests; those come with a formal request to support. */
export async function buildDataExport(deps: Pick<Deps, 'db' | 'now'>, userId: string) {
  const { db } = deps;
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError('NOT_FOUND', 'Account not found.');
  const by = <T extends { userId: unknown }>(t: T) => eq(t.userId as never, userId);

  const tickets = await db
    .select()
    .from(supportTickets)
    .where(by(supportTickets))
    .orderBy(asc(supportTickets.createdAt));
  const messages = tickets.length
    ? await db
        .select()
        .from(supportMessages)
        .where(
          and(
            inArray(
              supportMessages.ticketId,
              tickets.map((t) => t.id),
            ),
            ne(supportMessages.author, 'note'),
          ),
        )
        .orderBy(asc(supportMessages.createdAt))
    : [];

  return {
    format: EXPORT_FORMAT,
    exportedAt: deps.now().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt,
      lastSeenAt: user.lastSeenAt,
      deletionRequestedAt: user.deletionRequestedAt,
    },
    signInMethods: clean(
      await db
        .select({ provider: authIdentities.provider, createdAt: authIdentities.createdAt })
        .from(authIdentities)
        .where(by(authIdentities)),
    ),
    profile: clean(await db.select().from(learnerProfiles).where(by(learnerProfiles)))[0] ?? null,
    conversations: clean(
      await db
        .select()
        .from(conversationSessions)
        .where(by(conversationSessions))
        .orderBy(asc(conversationSessions.startedAt)),
    ),
    corrections: clean(await db.select().from(corrections).where(by(corrections))),
    assessments: clean(await db.select().from(assessments).where(by(assessments))),
    skills: clean(await db.select().from(learnerSkills).where(by(learnerSkills))),
    skillEvidence: clean(await db.select().from(skillEvidence).where(by(skillEvidence))),
    notebook: clean(await db.select().from(notebookCards).where(by(notebookCards))),
    coachMemories: clean(await db.select().from(coachMemories).where(by(coachMemories))),
    streakFreezes: clean(await db.select().from(streakFreezes).where(by(streakFreezes))),
    parentalConsent: clean(await db.select().from(parentalConsents).where(by(parentalConsents))),
    subscriptions: clean(await db.select().from(subscriptions).where(by(subscriptions))),
    cancelFeedback: clean(await db.select().from(cancelFeedback).where(by(cancelFeedback))),
    grants: clean(await db.select().from(entitlementGrants).where(by(entitlementGrants))),
    promoCodesUsed: await db
      .select({ code: promoCodes.code, usedAt: promoRedemptions.createdAt })
      .from(promoRedemptions)
      .innerJoin(promoCodes, eq(promoCodes.id, promoRedemptions.codeId))
      .where(eq(promoRedemptions.userId, userId)),
    offers: clean(await db.select().from(userOffers).where(by(userOffers))),
    devices: clean(await db.select().from(deviceTokens).where(by(deviceTokens))),
    notificationSettings: clean(
      await db.select().from(notificationPreferences).where(by(notificationPreferences)),
    ),
    notifications: clean(await db.select().from(notifications).where(by(notifications))),
    helpRequests: clean(tickets).map((t) => ({
      ...t,
      messages: clean(messages.filter((m) => m.ticketId === t.id)).map(
        ({ ticketId: _, ...m }) => m,
      ),
    })),
  };
}
