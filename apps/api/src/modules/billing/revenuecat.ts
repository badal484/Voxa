import { z } from 'zod';
import type { PaidPlan, Store } from '@voxa/shared';

/**
 * RevenueCat webhook payload (only the fields we use; everything else is kept in
 * webhook_events.payload for support). Unknown event types are recorded and ignored.
 */
export const revenueCatEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  app_user_id: z.string().optional(),
  original_app_user_id: z.string().optional(),
  aliases: z.array(z.string()).nullish(),
  product_id: z.string().nullish(),
  entitlement_ids: z.array(z.string()).nullish(),
  period_type: z.string().nullish(),
  expiration_at_ms: z.number().nullish(),
  grace_period_expiration_at_ms: z.number().nullish(),
  event_timestamp_ms: z.number().nullish(),
  store: z.string().nullish(),
  environment: z.string().nullish(),
  original_transaction_id: z.string().nullish(),
  transaction_id: z.string().nullish(),
  presented_offering_id: z.string().nullish(),
  cancel_reason: z.string().nullish(),
  transferred_from: z.array(z.string()).nullish(),
  transferred_to: z.array(z.string()).nullish(),
});
export type RevenueCatEvent = z.infer<typeof revenueCatEventSchema>;
export const revenueCatWebhookSchema = z.object({ event: revenueCatEventSchema });

const STORE_MAP: Record<string, Store> = {
  APP_STORE: 'app_store',
  MAC_APP_STORE: 'app_store',
  app_store: 'app_store',
  mac_app_store: 'app_store',
  PLAY_STORE: 'play_store',
  play_store: 'play_store',
  STRIPE: 'stripe',
  stripe: 'stripe',
  RC_BILLING: 'stripe',
  rc_billing: 'stripe',
  PROMOTIONAL: 'promotional',
  promotional: 'promotional',
};
export const toStore = (s: string | null | undefined): Store => (s && STORE_MAP[s]) || 'other';

/** The plan a purchase unlocks, from its RevenueCat entitlements (or the product id as a hint). */
export function planFor(
  entitlementIds: readonly string[] | null | undefined,
  productId?: string | null,
): PaidPlan {
  if (entitlementIds?.includes('premium')) return 'premium';
  if (entitlementIds?.includes('pro')) return 'pro';
  return productId?.toLowerCase().includes('premium') ? 'premium' : 'pro';
}

export type SubscriptionStatus =
  'trial' | 'active' | 'cancelled_active' | 'billing_issue' | 'paused' | 'expired';

export interface SubscriptionChange {
  status: SubscriptionStatus;
  willRenew: boolean;
  expiresAt: Date | null;
}

const GRANTING = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'NON_RENEWING_PURCHASE',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT',
  'REFUND_REVERSED',
]);

/**
 * How one event changes a subscription. Access is always decided by the expiry time, so a
 * refund (a CANCELLATION whose expiry is the refund time) ends access at once. Returns null for
 * events that don't change access (TEST, PRODUCT_CHANGE, TRANSFER…).
 */
export function changeFor(e: RevenueCatEvent, now: Date): SubscriptionChange | null {
  const expiresAt = e.expiration_at_ms ? new Date(e.expiration_at_ms) : null;
  const live = !expiresAt || expiresAt > now;
  const trial = e.period_type === 'TRIAL';
  if (GRANTING.has(e.type)) {
    return {
      status: !live ? 'expired' : trial ? 'trial' : 'active',
      willRenew: e.type !== 'NON_RENEWING_PURCHASE',
      expiresAt,
    };
  }
  switch (e.type) {
    case 'CANCELLATION':
      return { status: live ? 'cancelled_active' : 'expired', willRenew: false, expiresAt };
    case 'BILLING_ISSUE': {
      // Access continues through the store's grace period, if there is one.
      const grace = e.grace_period_expiration_at_ms
        ? new Date(e.grace_period_expiration_at_ms)
        : expiresAt;
      return { status: 'billing_issue', willRenew: true, expiresAt: grace };
    }
    case 'SUBSCRIPTION_PAUSED':
      return { status: 'paused', willRenew: true, expiresAt };
    case 'EXPIRATION':
      return { status: 'expired', willRenew: false, expiresAt: expiresAt ?? now };
    default:
      return null;
  }
}

/** RevenueCat REST v1 subscriber (only what we read). */
export const revenueCatSubscriberSchema = z.object({
  subscriber: z.object({
    entitlements: z
      .record(
        z.string(),
        z.object({
          expires_date: z.string().nullish(),
          grace_period_expires_date: z.string().nullish(),
          product_identifier: z.string(),
        }),
      )
      .default({}),
    subscriptions: z
      .record(
        z.string(),
        z.object({
          expires_date: z.string().nullish(),
          grace_period_expires_date: z.string().nullish(),
          period_type: z.string().nullish(),
          store: z.string().nullish(),
          unsubscribe_detected_at: z.string().nullish(),
          billing_issues_detected_at: z.string().nullish(),
          refunded_at: z.string().nullish(),
          is_sandbox: z.boolean().nullish(),
        }),
      )
      .default({}),
  }),
});
export type RevenueCatSubscriber = z.infer<typeof revenueCatSubscriberSchema>;

export interface SubscriberProduct {
  productId: string;
  plan: PaidPlan;
  store: Store;
  change: SubscriptionChange;
  periodType: string | null;
  sandbox: boolean;
}

/** The subscriber's products that carry an entitlement, as subscription changes. */
export function productsFromSubscriber(sub: RevenueCatSubscriber, now: Date): SubscriberProduct[] {
  const out: SubscriberProduct[] = [];
  const entitlementsByProduct = new Map<string, string[]>();
  for (const [id, e] of Object.entries(sub.subscriber.entitlements)) {
    entitlementsByProduct.set(e.product_identifier, [
      ...(entitlementsByProduct.get(e.product_identifier) ?? []),
      id,
    ]);
  }
  for (const [productId, s] of Object.entries(sub.subscriber.subscriptions)) {
    const ents = entitlementsByProduct.get(productId);
    if (!ents) continue; // not a Voxa plan
    const end = s.refunded_at ?? s.grace_period_expires_date ?? s.expires_date ?? null;
    const expiresAt = end ? new Date(end) : null;
    const live = !expiresAt || expiresAt > now;
    const status: SubscriptionStatus = !live
      ? 'expired'
      : s.billing_issues_detected_at
        ? 'billing_issue'
        : s.unsubscribe_detected_at
          ? 'cancelled_active'
          : s.period_type === 'trial'
            ? 'trial'
            : 'active';
    out.push({
      productId,
      plan: planFor(ents, productId),
      store: toStore(s.store),
      change: { status, willRenew: live && !s.unsubscribe_detected_at, expiresAt },
      periodType: s.period_type?.toUpperCase() ?? null,
      sandbox: !!s.is_sandbox,
    });
  }
  return out;
}
