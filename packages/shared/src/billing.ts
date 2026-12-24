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

export const redeemCodeBodySchema = z.object({ code: z.string().trim().min(3).max(40) }).strict();
export type RedeemCodeBody = z.infer<typeof redeemCodeBodySchema>;
export const redeemCodeResponseSchema = z.object({
  plan: planSchema,
  days: z.number().int(),
  entitlement: entitlementSchema,
});
export type RedeemCodeResponse = z.infer<typeof redeemCodeResponseSchema>;
