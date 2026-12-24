# 0006: Plans, notifications, offers and the admin panel

Status: accepted (Phase 3)

## Context

Phase 3 adds the parts that earn money and talk to learners outside the app. Getting them wrong costs trust: a paywall that lies about a countdown, a reminder at 3 am, an admin who can read every email address with no trace. The spec is [`ADMIN_NOTIFICATIONS_OFFERS.md`](../product/ADMIN_NOTIFICATIONS_OFFERS.md).

## Decisions

**The server decides access.** RevenueCat does the store work (receipts, Apple promotional offer signing, Google subscription options). Its webhook (checked with the shared `Authorization` value, compared as SHA-256 in constant time) and a REST re-check after each purchase update `subscriptions`; promo codes and admin gifts are `access_grants`. `BillingService.entitlement` merges both, so the app never trusts its own copy. Webhook events are stored and de-duplicated by id. Older events never overwrite newer ones.

**Free means a real daily practice, not a demo.** Free gets 5 conversation minutes a day, Pro 30 and Premium 60, counted in the learner's time zone. Level tests and notebook reviews are always free. When the minutes run out the API returns `PLAN_LIMIT_REACHED` (402), and a call is capped at the minutes left.

**One gatekeeper for every notification.** Journeys, billing messages, offers and admin campaigns all go through `NotificationsService.deliver`, which runs the pure `decide` function. In order it checks: holdout group, teen mode, consent, category switch, quiet hours (22:00 to 08:00 local; defer or inbox only), a cap of 2 pushes a day, and a marketing cap of 1 a day and 3 a week. It also backs off from learners who ignore 5 in a row. A unique `(user_id, dedupe_key)` makes every message send at most once. Everything lands in the 30-day inbox even when the push is held back.

**Journeys are a pure function run hourly.** Instead of per-user state machines, a cron job (`journeys`, minute 3) takes a snapshot of each learner and asks `journeyMessages` what is due. It sends at most one optional message per learner per hour, near the time they usually practise. This is simpler to test and to reason about than delayed jobs per user. The cost is up to an hour of delay.

**Offers are honest.** One active offer per learner, the highest priority one they are eligible for. Its countdown is fixed when it is first shown to them (`user_offers.expires_at`), so reopening the app never resets it. Teens never see offers. An offer counts as redeemed only when a purchase arrives with its RevenueCat offering.

**Admin access is separate and audited.** Admin accounts are their own table. Sign-in is an emailed code, then mandatory TOTP (RFC 6238, secret encrypted with AES-256-GCM under `ADMIN_ENCRYPTION_KEY`, codes cannot be replayed). Sessions are opaque tokens with a 30-minute idle timeout and a 12-hour maximum. Six roles map to permissions in `@voxa/shared`, checked on every route. PII is masked unless an admin reveals it with a reason. Every write goes to `admin_audit_log`, which a database trigger makes append-only. A second admin must approve campaigns to more than 1,000 people and discounts over 50%. Campaigns require a test send, go out in batches of 200 that re-check the status, and have an emergency stop.

## Deferred

These are deliberately left out of Phase 3. They are listed in the roadmap.

- Content editing CMS (read-only view only).
- Localisation of notifications.
- AI quality tooling.
- Experiments and feature flags.
- B2B seats.
- Referrals.
- Stripe web checkout.
- Google Workspace SSO for admins (replaced by email code plus TOTP).
- In-app messages.
- A/B campaign variants.
- Scheduled and local-time campaigns.
- Impersonation.

## Consequences

- Real keys are needed before any of this works on devices: RevenueCat SDK keys in `apps/mobile/src/config`, store products and offerings, `google-services.json` and `GoogleService-Info.plist`, and the iOS Push capability. Builds without them still run: the paywall says purchases are not set up, and push stays off.
- The worker runs campaigns, journeys and maintenance; it must be running for any push to go out.
