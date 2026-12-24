import { z } from 'zod';
import { planSchema } from './billing.js';

export const OFFER_TYPES = [
  'onboarding', // saw the paywall, didn't start a trial
  'trial_save', // trial ended without paying
  'win_back', // subscription expired
  'upgrade', // monthly → annual
  'seasonal',
  'grant', // free access, no purchase (scholarship, goodwill)
] as const;
export const offerTypeSchema = z.enum(OFFER_TYPES);
export type OfferType = z.infer<typeof offerTypeSchema>;

export const SUBSCRIPTION_STATES = [
  'never',
  'trial',
  'trial_expired',
  'active',
  'cancelled_active',
  'expired',
] as const;
export const subscriptionStateSchema = z.enum(SUBSCRIPTION_STATES);
export type SubscriptionState = z.infer<typeof subscriptionStateSchema>;

/** How an offer maps onto each store. The price itself always comes from the store. */
export const storeMappingSchema = z.object({
  /** RevenueCat offering to show on the paywall. */
  offeringId: z.string().max(100).optional(),
  /** Apple promotional offer identifier (signed through RevenueCat). */
  appleOfferId: z.string().max(100).optional(),
  /** Google Play developer-determined offer (subscription option) id. */
  googleOfferId: z.string().max(100).optional(),
  /** Free access instead of a purchase. */
  grantPlan: planSchema.optional(),
  grantDays: z.number().int().min(1).max(366).optional(),
});
export type StoreMapping = z.infer<typeof storeMappingSchema>;

export const offerRulesSchema = z.object({
  platforms: z.array(z.enum(['ios', 'android'])).optional(),
  subscriptionStates: z.array(subscriptionStateSchema).optional(),
  minDaysSinceExpired: z.number().int().min(0).optional(),
  maxDaysSinceExpired: z.number().int().min(0).optional(),
  goals: z.array(z.string()).optional(),
  nativeLanguages: z.array(z.string()).optional(),
  minAccountAgeDays: z.number().int().min(0).optional(),
  maxRedemptionsPerUser: z.number().int().min(1).default(1),
  /** No other offer redeemed within this many days. */
  cooldownDays: z.number().int().min(0).default(90),
});
export type OfferRules = z.infer<typeof offerRulesSchema>;

/** The one offer the app may show right now (null when none). */
export const activeOfferSchema = z.object({
  id: z.string(),
  offerId: z.string(),
  type: offerTypeSchema,
  title: z.string(),
  /** "40% off your first year". */
  label: z.string(),
  /** Honest countdown: when this offer really ends for this learner. */
  expiresAt: z.string().nullable(),
  store: storeMappingSchema,
});
export type ActiveOffer = z.infer<typeof activeOfferSchema>;
export const activeOfferResponseSchema = z.object({ offer: activeOfferSchema.nullable() });
export type ActiveOfferResponse = z.infer<typeof activeOfferResponseSchema>;

export const activeOfferQuerySchema = z
  .object({ platform: z.enum(['ios', 'android']).optional() })
  .strict();
export type ActiveOfferQuery = z.infer<typeof activeOfferQuerySchema>;
