import type { SegmentRules } from '@voxa/shared';
import { and, asc, eq, gt, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { learnerProfiles, users } from '../../db/schema.js';

const DAY_MS = 86_400_000;

function hasPlan(plan: 'pro' | 'premium', at: string): SQL {
  return sql`(exists (select 1 from subscriptions s where s.user_id = ${users.id} and s.plan = ${plan}
      and s.status <> 'expired' and (s.expires_at is null or s.expires_at > ${at}::timestamptz))
    or exists (select 1 from entitlement_grants g where g.user_id = ${users.id} and g.plan = ${plan}
      and g.revoked_at is null and g.starts_at <= ${at}::timestamptz and g.expires_at > ${at}::timestamptz))`;
}

/** SQL conditions for a segment; always active, onboarded learners only. */
export function segmentWhere(rules: SegmentRules, now: Date): SQL {
  const at = now.toISOString();
  const conds: SQL[] = [
    eq(users.status, 'active'),
    isNotNull(learnerProfiles.onboardingCompletedAt),
  ];
  if (rules.userIds) conds.push(inArray(users.id, rules.userIds));
  if (rules.goals) conds.push(inArray(learnerProfiles.goal, rules.goals));
  if (rules.nativeLanguages)
    conds.push(inArray(learnerProfiles.nativeLanguage, rules.nativeLanguages));
  if (rules.signedUpAfter)
    conds.push(sql`${users.createdAt} >= ${rules.signedUpAfter}::timestamptz`);
  if (rules.signedUpBefore)
    conds.push(sql`${users.createdAt} < ${rules.signedUpBefore}::timestamptz`);
  if (rules.plans) {
    const parts = rules.plans.map((p) =>
      p === 'free'
        ? sql`(not ${hasPlan('pro', at)} and not ${hasPlan('premium', at)})`
        : hasPlan(p, at),
    );
    conds.push(sql`(${sql.join(parts, sql` or `)})`);
  }
  if (rules.platforms) {
    conds.push(sql`exists (select 1 from device_tokens d where d.user_id = ${users.id} and d.invalid_at is null
      and d.platform in (${sql.join(
        rules.platforms.map((p) => sql`${p}`),
        sql`, `,
      )}))`);
  }
  const practisedSince = (days: number) =>
    sql`exists (select 1 from conversation_sessions c where c.user_id = ${users.id} and c.status = 'completed'
      and c.created_at > ${new Date(now.getTime() - days * DAY_MS).toISOString()}::timestamptz)`;
  if (rules.minDaysInactive !== undefined)
    conds.push(sql`not ${practisedSince(rules.minDaysInactive)}`);
  if (rules.maxDaysInactive !== undefined) conds.push(practisedSince(rules.maxDaysInactive));
  if (rules.marketingConsent !== undefined) {
    conds.push(
      sql`coalesce((select p.marketing_consent from notification_preferences p where p.user_id = ${users.id}), false) = ${rules.marketingConsent}`,
    );
  }
  if (rules.excludeCampaignWithinDays) {
    conds.push(sql`not exists (select 1 from notifications n where n.user_id = ${users.id} and n.campaign_id is not null
      and n.created_at > ${new Date(now.getTime() - rules.excludeCampaignWithinDays * DAY_MS).toISOString()}::timestamptz)`);
  }
  return and(...conds)!;
}

export async function segmentCount(db: Db, rules: SegmentRules, now: Date): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .innerJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
    .where(segmentWhere(rules, now));
  return row?.n ?? 0;
}

/** Learners in a segment, in id order, from after `cursor`. */
export async function segmentPage(
  db: Db,
  rules: SegmentRules,
  now: Date,
  cursor: string,
  limit: number,
): Promise<{ id: string; name: string | null }[]> {
  return db
    .select({ id: users.id, name: learnerProfiles.displayName })
    .from(users)
    .innerJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
    .where(and(segmentWhere(rules, now), gt(users.id, cursor)))
    .orderBy(asc(users.id))
    .limit(limit);
}
