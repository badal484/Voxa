import { z } from 'zod';

/** Plans, highest last. RevenueCat entitlement identifiers use the same names (`pro`, `premium`). */
export const PLANS = ['free', 'pro', 'premium'] as const;
export const planSchema = z.enum(PLANS);
export type Plan = z.infer<typeof planSchema>;
export const PAID_PLANS = ['pro', 'premium'] as const satisfies readonly Plan[];
export type PaidPlan = (typeof PAID_PLANS)[number];

export const planRank = (p: Plan): number => PLANS.indexOf(p);

/**
 * What each plan includes. Placement tests, check-ins and notebook reviews are free for everyone:
 * a learner should always be able to see their level and keep what they learned.
 * Paid plans have fair-use limits too, to protect margins against abuse.
 */
export const PLAN_LIMITS: Record<Plan, { dailyTalkMinutes: number }> = {
  free: { dailyTalkMinutes: 5 },
  pro: { dailyTalkMinutes: 30 },
  premium: { dailyTalkMinutes: 60 },
};

/** Streak freezes a month: each covers one missed day so the streak survives. */
/** A freeze only protects a streak of at least this many days. */
export const MIN_STREAK_TO_FREEZE = 2;

export const STREAK_FREEZES_PER_MONTH: Record<Plan, number> = { free: 1, pro: 2, premium: 2 };

export const ENTITLEMENT_STATUSES = [
  'none', // free plan
  'trial',
  'active',
  'cancelled_active', // auto-renew off, still paid up
  'billing_issue', // renewal failed, store grace period
  'granted', // free access from a promo code, support or a scholarship
] as const;

export const STORES = ['app_store', 'play_store', 'stripe', 'promotional', 'other'] as const;
export const storeSchema = z.enum(STORES);
export type Store = z.infer<typeof storeSchema>;

export const entitlementSchema = z.object({
  plan: planSchema,
  status: z.enum(ENTITLEMENT_STATUSES),
  store: storeSchema.nullable(),
  /** When paid access ends (null: free plan, or no end date). */
  expiresAt: z.string().nullable(),
  willRenew: z.boolean(),
  usage: z.object({
    talkMinutesToday: z.number(),
    dailyTalkMinutes: z.number().int(),
    remainingMinutes: z.number(),
  }),
});
export type Entitlement = z.infer<typeof entitlementSchema>;

/** Why a learner is thinking of cancelling (asked once, optional). */
export const CANCEL_REASONS = [
  'too_expensive',
  'not_using',
  'other_app',
  'reached_goal',
  'not_working',
  'other',
] as const;
export const cancelFeedbackBodySchema = z
  .object({ reason: z.enum(CANCEL_REASONS), note: z.string().trim().max(500).optional() })
  .strict();
export type CancelFeedbackBody = z.infer<typeof cancelFeedbackBodySchema>;

export const redeemCodeBodySchema = z.object({ code: z.string().trim().min(3).max(40) }).strict();
export type RedeemCodeBody = z.infer<typeof redeemCodeBodySchema>;
export const redeemCodeResponseSchema = z.object({
  plan: planSchema,
  days: z.number().int(),
  entitlement: entitlementSchema,
});
export type RedeemCodeResponse = z.infer<typeof redeemCodeResponseSchema>;
