# Admin Panel, Notification System and Offer System

*Companion to `BLUEPRINT.md` and `LEARNING_ENGINE.md`. Describes how the team runs the app day to day: the admin panel, how notifications (automatic and manual) work, and how discounts, promo codes and other offers work. Version 1, December 2026.*

> **For Claude Code:** the admin panel is `apps/admin`; the backend lives in `apps/api` modules `admin`, `notifications`, `offers`, `campaigns`, `segments`; scheduled and bulk sending runs in `apps/worker`. Build steps are in Section 6.

---

## 1. Admin panel

### 1.1 What it is and who uses it

A private web app (not in the mobile app) where your team manages users, content, AI quality, notifications, offers, money and system health.

| Role | Can do |
|---|---|
| **Super Admin** (founder) | Everything, including managing other admins, money settings and deleting data |
| **Admin / Ops** | Users, subscriptions (view), offers, campaigns, settings (not admin management) |
| **Content Editor** | Lessons, scenarios, skill graph, translations |
| **Linguist / Reviewer** | Review reported corrections, eval cases, L1 error library |
| **Marketing** | Segments, notification campaigns, offers (needs approval to send to big audiences), analytics |
| **Support Agent** | Look up users, see subscription and session history, extend access, refunds (via store links), with personal data partly hidden |
| **Analyst (read-only)** | Dashboards and exports, personal data hidden |
| **B2B Org Admin** (a customer, separate portal) | Their own company's seats, invites, team progress reports |

Permissions are **fine-grained** (`users.read`, `users.pii.read`, `campaigns.send`, `campaigns.approve`, `offers.create`, `content.publish`…). Roles are bundles of permissions, so you can add new roles without code changes.

### 1.2 Tech

- **Frontend:** React + Vite + TypeScript, **TanStack Router/Query**, **shadcn/ui** + Tailwind, **TanStack Table** for big tables, **Recharts** for charts, **react-hook-form + zod** (same zod schemas as the API, from `packages/shared`).
- **Backend:** the same Express API under `/admin/v1/*` with a separate auth middleware and permission checks on **every** route.
- **Hosting:** separate subdomain (e.g. `admin.yourapp.com`) behind **Cloudflare Access** or similar (only company Google accounts can even load the page), plus the app's own login.

### 1.3 Security (an admin panel is the most dangerous part of the system)

- Login with company Google Workspace SSO + **mandatory 2FA** (passkeys or authenticator app).
- **Audit log for every action**: who, what, when, before/after values, IP. Cannot be edited or deleted, even by Super Admin.
- **Personal data masked by default** (email shows `pr***@gmail.com`); revealing it requires the `users.pii.read` permission, a reason, and is logged.
- **"View as user"** (impersonation) is **read-only**, time-limited (15 min), logged, and shows a banner. Admins never see raw recordings unless the user shared them in a support ticket.
- Dangerous actions (delete user, send to all users, change prices, create offers above 50% off) need a **second person to approve** ("four-eyes rule").
- Session timeout after 30 minutes idle; IP allow-list optional.
- Admin API has its own rate limits and is never reachable from the mobile app's tokens.

### 1.4 Sections of the admin panel

#### A. Home dashboard
- Today: new users, trials started, new paid, revenue (from RevenueCat/Stripe), refunds, active learners, minutes spoken.
- Health: voice latency p50/p95 by region, error rate by AI provider, crash-free rate, queue backlog.
- **AI cost today** vs revenue today, per plan and per country; alerts if cost per user jumps.
- Learning value: average score change (30 days), sessions per active user, confidence trend.
- Alerts panel: provider outage, cost spike, high refund rate, campaign failures.

#### B. Users
- Search by email, user ID, phone, store transaction ID, referral code.
- **User profile page:**
  - Account: sign-up date, country, languages, device(s), app version, login methods, consents.
  - Subscription: plan, status, store, renewal date, trial history, offers used, payment issues, link to RevenueCat customer page.
  - Learning: level, score history graph, skills mastery, journey, recent sessions (transcript view, recordings only if consented), mistakes, streak.
  - Notifications: permission status, push tokens, what was sent and opened (last 90 days), preferences.
  - Support: tickets, notes from agents (internal), flags.
- **Actions** (each permissioned and logged): grant free Pro days (goodwill), reset streak/restore streak, change level, resend verification, revoke sessions (log out everywhere), block/unblock (abuse), export data (GDPR), delete account (approval required), send a one-off message to this user.

#### C. Subscriptions & revenue
- Revenue by day/week/month, by country tier, by plan, by store (Apple/Google/web), new vs renewal.
- MRR, ARR, churn, trial conversion, refund rate, LTV estimates, cohort tables.
- Mostly read from **RevenueCat** (charts and webhooks) and **Stripe**; the admin panel shows a combined view.
- **Price tier management:** see which countries are in which price tier; changing store prices still happens in App Store Connect / Play Console (the panel shows a checklist and links), web prices change in Stripe.

#### D. Content (CMS)
- **Scenarios and lessons:** create/edit with a form, preview as the learner would see it, try it with the AI tutor inside the admin panel, status flow `draft → in review → published → archived`, versioning with rollback.
- **Skill graph editor:** list and visual graph view, prerequisites, goal weights, validation (no loops, no missing prerequisites).
- **Item bank:** placement and check-in test items with difficulty values and statistics (how many people got them right, calibrated difficulty).
- **Coach personas:** name, voice, personality, avatar per language.
- **Media:** images, audio (pre-generated TTS cache: regenerate when text changes).
- **AI generation helper:** "Generate 10 B1 role-plays for nurses about patient handover", then a human edits and approves.

#### E. Localization
- All UI strings and content strings by language, with status (machine-translated / reviewed / outdated).
- Glossary of fixed terms per language.
- Screenshot previews for overflow checks.
- **L1 error library** editor per native language.
- Invite external reviewers (freelance translators, community volunteers) with access only to their language.

#### F. AI quality
- **Prompt registry:** every prompt with versions, diff view, which version is live, % rollout (e.g. 10% get the new prompt).
- **Eval runs:** results of each eval set per prompt/model version; release blocked if worse.
- **Reported corrections queue:** user said "this correction is wrong" → reviewer sees context → marks correct/incorrect → becomes an eval case.
- **Session sampling:** random sessions scored by LLM-as-judge; low-scoring ones flagged for human review.
- **Safety queue:** conversations flagged by moderation (self-harm, abuse, jailbreak attempts) for review, with strict access.

#### G. Notifications & campaigns (Section 2)
Templates, automatic journeys, manual campaigns, segments, approvals, results.

#### H. Offers & promo codes (Section 3)
Create offers, codes, eligibility rules, budgets, results.

#### I. Segments (audience builder)
- Build audiences with filters: country, language, level, goal, plan, trial status, days since last session, streak, score change, app version, platform, notification permission, offers used, B2B org, signup date, cancelled-but-active, etc.
- Combine with AND/OR, see **live audience size** before saving.
- Segments are **dynamic** (re-evaluated when used) or **snapshot** (fixed list at a moment in time).
- Upload a CSV of user IDs (for special cases).
- Used by notifications, offers, experiments and in-app messages.

#### J. Experiments & feature flags
- Shows flags and A/B tests (PostHog), with results per variant: conversion, retention, score improvement.
- **Remote config:** model routing table, minute limits per plan, latency patience defaults, kill switches (disable a provider/feature/prompt instantly), minimum app version (force update), maintenance message.

#### K. B2B organisations
- Companies, contracts, seats (bought/used), admins, SSO settings, invoices (Stripe), usage and progress reports, renewal dates.
- Create org invite links/codes; bulk import learners from CSV.

#### L. Support
- Integrated with your helpdesk (Intercom/Zendesk/Crisp): open ticket shows the user profile panel automatically.
- Macros for common answers in all Tier 1 languages.
- Refunds: App Store refunds are decided by Apple (show the user how to request); Google Play refunds can be issued from Play Console or the API; Stripe refunds directly from the panel.

#### M. System & audit
- Audit log search, admin users and roles, API keys (for B2B integrations), webhooks status (RevenueCat/Stripe/LiveKit deliveries and failures), queue dashboards (Bull Board), data export jobs, deletion requests and their progress.

---

## 2. Notification system

### 2.1 Channels

| Channel | Used for | Provider |
|---|---|---|
| **Push** (iOS/Android) | Reminders, achievements, campaigns, offers | Firebase Cloud Messaging (Android + iOS via APNs) through **firebase-admin** in Node |
| **In-app inbox** | A notifications screen inside the app; anything important stays here even if push is off | Your own DB + API |
| **In-app messages** (banners, modals, bottom sheets) | Offers, announcements, surveys, "what's new" | Your own system, targeted by segments |
| **Email** | Receipts-like messages, weekly coach letter, trial reminder, win-back, account/security | Amazon SES, Postmark or Resend; templates with React Email |
| **WhatsApp** (optional, later) | Reminders in markets where WhatsApp is more used than email (Brazil, India, Indonesia) | WhatsApp Business Platform; only with explicit opt-in, using approved templates |
| **SMS** | Only for login OTP if you use phone login | Twilio or similar |

### 2.2 Notification types

| Type | Examples | Who creates it | Can user turn off? |
|---|---|---|---|
| **Transactional / account** | "Your trial ends in 2 days", "Payment problem", "New login on another device", data export ready | System | No (only legally required/critical ones) |
| **Learning reminders** | "Your 10-minute session is ready", "3 mistakes are due for review", "Interview in 1 hour: quick warm-up?" | Automatic (learning engine) | Yes |
| **Progress & celebration** | "New score: 52 (+4)!", "You beat the 'I have worked' mistake", "30-day before/after is ready" | Automatic | Yes |
| **Coach messages** | Weekly coach letter, "How did your interview go?" | Automatic (AI-written, template-checked) | Yes |
| **Product updates** | "New: meeting practice with two characters" | Manual campaign | Yes |
| **Marketing & offers** | Sale, win-back, upgrade offer | Manual campaign or automatic journey | Yes, and requires marketing consent where the law says so |

The user controls these in **Settings → Notifications** per category, plus **quiet hours** and **preferred reminder time**.

### 2.3 Architecture

```
 Triggers                               Notification service (apps/api + apps/worker)
 ─────────                              ──────────────────────────────────────────────
 • App events (session done,      ┌──▶ 1. Create "notification job" (type, user/segment, template, data)
   score changed, trial started)  │    2. Audience resolution (segment → user IDs, in batches of 1,000)
 • Scheduled (daily reminder,     │    3. Per user, the GATEKEEPER checks:
   check-in due, weekly letter)   │         - user preferences & consent for this category
 • Journeys (lifecycle flows)  ───┤         - quiet hours (user's local time)
 • Manual campaigns from admin    │         - frequency caps (e.g. max 1 marketing push/day, 3/week,
 • Offer system                   │           max 2 pushes/day total)
                                  │         - priority (transactional > reminder > marketing)
                                  │         - dedupe (same message not sent twice)
                                  │         - suppression (uninstalled, invalid token, blocked, deleted)
                                  │    4. Localise: pick template in user's language (fallback chain),
                                  │       fill variables ({name}, {score}, {streak})
                                  │    5. Choose channel(s): push → in-app inbox always → email if needed
                                  │    6. Schedule send time (now / user's local time / best time)
                                  │    7. Send via provider (FCM / email / WhatsApp), with retries
                                  │    8. Record delivery, open, click (deep link), conversion
                                  └──  9. Clean invalid tokens; update stats in admin
```

**Queues:** BullMQ queues `notify:transactional` (highest priority, sent immediately), `notify:reminders`, `notify:campaigns` (rate-limited, e.g. 500 messages/second, to protect your servers when everyone opens the app at once).

### 2.4 Templates

A template is the reusable message, in every language:

```jsonc
{
  "key": "review_due",
  "category": "learning_reminder",
  "channels": ["push", "inbox"],
  "variants": {
    "en":    { "title": "{{count}} phrases to review", "body": "2 minutes now = you'll remember them for weeks." },
    "pt-BR": { "title": "{{count}} frases para revisar", "body": "2 minutos agora = você lembra por semanas." },
    "hi":    { "title": "दोहराने के लिए {{count}} वाक्यांश", "body": "अभी 2 मिनट = हफ्तों तक याद रहेगा।" }
  },
  "deepLink": "app://review",
  "image": null,
  "fallbackLanguage": "en",
  "version": 4
}
```

- **Variables** use ICU format for plurals ("1 phrase" vs "3 phrases" in every language).
- **Missing language?** Fallback chain: `pt-PT → pt-BR → en`. Admin shows which languages are missing before sending.
- **AI-assisted translation** in the admin panel: write in English → auto-translate all languages → reviewers for Tier 1 languages approve.
- **Rich push:** images, action buttons ("Start now", "Remind me later"), Android notification channels, iOS categories.
- **Deep links** open the exact screen (a lesson, the offer paywall, the score page). Every link is tested in the preview.

### 2.5 Automatic notifications: the learning journeys

These run without anyone pressing a button:

| Journey | Flow |
|---|---|
| **Onboarding (days 0–7)** | Day 0: welcome + first-session reminder if not done in 2 h → Day 1: "Your plan for today" → Day 2: first mistake review → Day 3: "Try a role-play about your job" → Day 5 (trial users): trial reminder 2 days before charge (required for trust) → Day 7: first weekly letter |
| **Daily reminder** | At the user's chosen time or their **learned best time** (when they usually practise); skipped if they already practised today; message content changes based on what's waiting (review due / new mission / streak at risk) |
| **Streak protection** | 2 hours before their day ends, if streak ≥ 3 and no practice: one friendly message. Never more than one. |
| **Upcoming event** | Interview/presentation they added: plan reminders + warm-up 1 hour before + "How did it go?" after |
| **Progress** | Check-in test due → result → celebration |
| **Lapsed user** | Day 3, 7, 14, 30 of inactivity: decreasing frequency, warm tone, show something new; after 30 days, only monthly; after 90 days, stop push (email only if consented) |
| **Trial and billing** | Trial started → day 5 reminder → converted (thank you) / not converted (offer journey, Section 3) → payment failure (fix payment link, grace period) |
| **Cancellation** | Cancelled but still active: "You still have access until {date}" + ask why (one-tap survey) → win-back offer 7 and 30 days after expiry (if eligible) |

Journeys are **defined as config** (JSON or a simple visual builder in admin later): steps, waits, conditions, exit rules (e.g. "exit if user practises").

### 2.6 Smart timing and caps (to avoid annoying people)

- **Best time to send:** learn from each user's past session times (e.g. median start time over last 14 days); default 7 pm local time.
- **Quiet hours:** default 10 pm–8 am local; never send marketing during quiet hours.
- **Caps:** max 2 pushes per day total, max 1 marketing per day, max 3 marketing per week. Transactional messages are exempt.
- **Fatigue detection:** if a user ignores 5 pushes in a row, reduce frequency automatically; if they disable push, rely on in-app inbox.
- **Holdout group:** 5% of users get no non-essential notifications, so you can measure if notifications really help retention (they should; if not, change them).

### 2.7 Manual notifications from the admin panel: yes, and safely

**Who can send:** users with `campaigns.create`. Sending to more than 1,000 people (or to "all users") needs `campaigns.approve` from a second person.

**Steps in the admin panel:**
1. **Create campaign** → name, goal (e.g. "announce meeting feature"), category (product update / marketing / offer).
2. **Audience** → choose a segment or build one; see the live count by country, language and platform; exclude groups (e.g. users who got a campaign in the last 3 days).
3. **Message** → pick a template or write a new one; auto-translate; preview per language and per platform (iOS lock screen, Android shade, in-app inbox); add image, buttons, deep link; optionally attach an offer (Section 3).
4. **Channels** → push, inbox, in-app banner, email.
5. **Timing** → now / a date and time / **"9 am in each user's local time"** (sends over ~24 hours as time zones arrive); respects quiet hours and caps.
6. **A/B test (optional)** → 2–4 message versions, 10% test group, winner sent automatically to the rest after X hours based on opens or conversions.
7. **Test send** → to yourself and team devices first (required step).
8. **Approval** → second person approves (if needed); shown in audit log.
9. **Send** → progress bar (queued / sent / delivered / failed); **pause and cancel** buttons stop remaining sends at once.
10. **Results** → delivered, opened, clicked, converted (opened app, started session, purchased), unsubscribed/disabled push, by language and country.

**Safety rails:**
- Big red **emergency stop** for all campaigns (kill switch).
- Variables checked before sending (no "Hi {{name}}" going out broken).
- A message in the wrong language for a segment shows a warning.
- Marketing messages are only sent to users with marketing consent where required (EU, UK, Brazil and others).
- Sending more than one large campaign per day triggers a warning.

### 2.8 Push permission and tokens (details that break things if missed)

- **Ask at the right time:** not on first launch. Ask after the first session: "Want a reminder at this time tomorrow?" with a custom screen first, then the OS prompt. On iOS, optionally use **provisional authorization** (quiet notifications that appear in the notification centre without a prompt).
- **Android 13+** requires the `POST_NOTIFICATIONS` runtime permission; create notification channels (Reminders, Progress, Offers, Account) so users can control them in system settings.
- **Token management:** store FCM tokens per device (`device_tokens` table); update on app start; remove when FCM says the token is invalid/unregistered; one user can have several devices; on logout, unlink the token.
- **Uninstall detection:** repeated "unregistered" errors = likely uninstalled; stop sending.

### 2.9 In-app inbox and in-app messages

- **Inbox:** every notification also lands here (except purely transactional duplicates), with read/unread, expiry date, and the same deep link. Users who disabled push still see messages.
- **In-app messages** are shown when the user opens the app or reaches a screen (`trigger: app_open | after_session | paywall_view | home_view`), targeted by segment, with frequency limits ("show max once"), start/end dates, and priority so only one shows at a time. Types: banner, bottom sheet, full-screen (rare: big announcements, major offers), survey (1–3 questions).
- These are fetched by the app from `/v1/messages` at app open, cached, and work offline for already-fetched messages.

### 2.10 Notification data model

```
notification_templates(id, key, category, channels[], variants jsonb, deep_link, image_url,
      version, status, created_by, updated_at)
segments(id, name, type[dynamic|snapshot], rules jsonb, estimated_size, created_by)
campaigns(id, name, category, segment_id, template_id, offer_id, channels[], schedule jsonb,
      ab_variants jsonb, status[draft|pending_approval|scheduled|sending|paused|done|cancelled],
      created_by, approved_by, stats jsonb)
journeys(id, key, definition jsonb, enabled, version)
journey_enrollments(id, journey_id, user_id, step, next_run_at, status)
notifications(id, user_id, campaign_id, journey_id, template_key, channel, language, title, body,
      deep_link, scheduled_at, sent_at, delivered_at, opened_at, clicked_at, status, error)
device_tokens(id, user_id, platform, token, app_version, locale, last_seen_at, invalid_at)
notification_preferences(user_id, category, push bool, email bool, whatsapp bool,
      quiet_start, quiet_end, preferred_time)
inbox_items(id, user_id, notification_id, read_at, expires_at)
in_app_messages(id, segment_id, trigger, type, content_i18n jsonb, deep_link, offer_id,
      start_at, end_at, max_views, priority, status)
```

### 2.11 Notification edge cases

| Case | Handling |
|---|---|
| User travels to another time zone | Use the device's current time zone (sent at every app open), not the sign-up one. |
| Daylight saving time changes | Store IANA time zones (`Europe/Berlin`), never fixed offsets. |
| Same user on 3 devices | Send to all active devices; mark as read everywhere when opened on one. |
| Push arrives after user already practised | Before sending reminders, check "practised today?" at send time, not at schedule time. |
| Campaign sent in wrong language | Fallback chain + pre-send warning; pause button. |
| FCM/APNs outage | Retries with backoff; in-app inbox still gets the message. |
| Huge campaign floods servers when everyone taps at once | Rate-limit sending (spread over minutes), autoscale API, cache home screen data. |
| User deleted account | Remove from all queues and journeys immediately; delete tokens. |
| Notification links to an old app version without that screen | Check `min_app_version` per campaign; older versions get a fallback link (home). |
| Child safety/age | No marketing to under-18 users if your policy or local law forbids it. |
| User complains of spam | Caps + fatigue detection + easy per-category toggles + holdout measurement. |

---

## 3. Offer system (discounts, trials, promo codes)

### 3.1 The key rule: offers must work with the app stores

On iPhone and Android, digital subscriptions bought inside the app must use **Apple's and Google's billing** in most countries. So you can't just "apply 50% off" in your own database. Each offer type maps to a store feature, and **RevenueCat** connects them all to one system. Web purchases (where allowed) use **Stripe** coupons.

| Offer type | Apple App Store | Google Play | Web (Stripe) |
|---|---|---|---|
| **Free trial for new subscribers** | Introductory offer (free trial) | Free trial offer phase | Trial period on price |
| **Discounted first period** (e.g. first year 40% off) | Introductory offer (pay up front / pay as you go) | Introductory price phase | Coupon "first period" |
| **Discount for existing or lapsed subscribers** (targeted, e.g. win-back) | **Promotional offers** (your server signs each offer) and **win-back offers** (Apple shows them to eligible lapsed users, iOS 18+) | **Developer-determined offers** (your app decides who sees them) | Coupons with restrictions |
| **Promo / redeem codes** (influencers, partners, support) | **Offer codes** (one-time-use or custom codes like `TEACHER25`, redeemed in App Store) | **Promo codes** (one-time or custom) | Promotion codes |
| **Free access grants** (scholarships, support goodwill, B2B) | RevenueCat **promotional entitlements** (no store purchase) | Same | Same |

> Store features and limits change; check Apple's and Google's current documentation when building. RevenueCat docs list exactly what each store supports.

### 3.2 Offer catalogue (what you'll actually run)

| Offer | Who | Example | Channel |
|---|---|---|---|
| **Standard trial** | New users | 7-day free trial on annual plan | Paywall |
| **Onboarding offer** | New users who saw the paywall and didn't start a trial | "40% off your first year" shown once, 24 h | Paywall (second view), push day 2 |
| **Trial-ended save** | Trial ended without paying | 30–50% off first year, 48 h | Push + in-app + email |
| **Cancellation save** | User taps "cancel" or turns off auto-renew | Offer a cheaper plan or 2 months at 50% (promotional offer / developer-determined offer) | In-app (when they visit subscription settings in your app), email |
| **Win-back** | Expired subscribers, 7/30/90 days | "Come back: 50% off 3 months" | Push, email, App Store win-back |
| **Upgrade** | Monthly subscribers | "Switch to annual, save 45%" | In-app after a good session |
| **Premium upsell** | Pro users using interview/meeting features a lot | Premium at a discount for the first month | In-app |
| **Seasonal sales** | Everyone eligible | New Year, back-to-school, Black Friday, Diwali, Ramadan, Lunar New Year | Campaign + paywall theme |
| **Referral reward** | Both referrer and friend | Friend: 14-day trial extended / discount; referrer: 1 free month (promotional entitlement) | Share link |
| **Partner / influencer codes** | Their followers | `MARIA30` = 30% off first year | Offer codes / promo codes / web coupons |
| **Student / teacher** | Verified students (later) | 50% off | Verification + promotional offer |
| **Scholarship** | Approved applicants | Free Pro for 6–12 months | Promotional entitlement |
| **B2B codes** | Company employees | Free access paid by employer | Org invite code → entitlement |
| **Support goodwill** | Users who had problems | 7–30 free days | Admin action → promotional entitlement |

### 3.3 How an offer works end to end (example: trial-ended save offer)

```
1. Trigger: RevenueCat webhook "trial expired, not converted" → API → event queue.
2. Eligibility engine checks:
     - offer is active, inside start/end dates, budget not used up
     - user matches the offer's segment (country tier, platform, language…)
     - user hasn't used this offer before (and isn't above the max offers per user, e.g. 1 per 90 days)
     - store eligibility (Apple/Google rules: e.g. intro offers only for new subscribers)
     - not a flagged abuse account
3. Create user_offer record: status "available", expires_at = now + 48 h.
4. Notify: push + inbox + email (if consented), all in the user's language, deep link → app://offer/{id}.
5. App opens offer paywall: fetches /v1/offers/active → shows countdown, price in local currency
   (from the store, never hard-coded), and the RevenueCat package for this offer.
6. Purchase:
     - iOS promotional offer: app asks backend for a signed offer → backend signs with your App Store key →
       purchase through RevenueCat.
     - Android developer-determined offer: purchase the offer token for that base plan.
     - Web: Stripe checkout with coupon applied.
7. RevenueCat webhook "purchase" → mark user_offer "redeemed" → update stats → stop any further
   save/win-back messages for this user.
8. If not used by expires_at → status "expired"; the journey decides whether a later offer is allowed.
```

### 3.4 Eligibility engine (one place decides who gets what)

```ts
type Offer = {
  id: string; key: string; type: OfferType;
  storeMapping: { appleOfferId?: string; googleOfferId?: string; stripeCouponId?: string;
                  revenueCatOffering?: string; entitlementDays?: number };
  discountLabel_i18n: Record<string, string>;     // "40% off your first year"
  segmentId?: string;
  rules: {
    platforms?: ('ios'|'android'|'web')[];
    countryTiers?: ('A'|'B'|'C'|'D')[];
    subscriptionStates?: ('never'|'trial_expired'|'active'|'cancelled_active'|'expired')[];
    minDaysSinceExpired?: number; maxDaysSinceExpired?: number;
    maxRedemptionsPerUser: number; cooldownDays: number;
    excludeIfOtherOfferRedeemedWithinDays?: number;
  };
  window: { startAt: string; endAt: string; userValidityHours?: number };
  budget?: { maxRedemptions?: number; maxDiscountValueUsd?: number };
  priority: number;                    // if several match, show the highest priority one only
  status: 'draft'|'pending_approval'|'active'|'paused'|'ended';
};
```

- Only **one offer at a time** per user (highest priority wins) so the app never feels like a discount store.
- Never show an offer **cheaper than a price the user already pays** in a way that makes loyal users feel cheated. Optionally, offer the same deal to existing users in the same campaign ("loyalty pricing"). Being fair is part of feeling valued.
- **Countdown timers must be honest**: if it says 48 hours, it really ends in 48 hours for that user.

### 3.5 Creating an offer in the admin panel

1. **Choose type** (save, win-back, seasonal, code, scholarship…).
2. **Pick store products**: the panel lists products/offers synced from RevenueCat (and shows a checklist if the offer must first be created in App Store Connect / Play Console, with links).
3. **Eligibility rules + segment**, with live audience size.
4. **Text and visuals** in all languages (auto-translate + review): title, discount label, paywall theme (e.g. New Year colours, Diwali lights animation).
5. **Window and budget**: dates, per-user validity, max redemptions.
6. **Delivery**: paywall replacement, in-app banner, push/email campaign (links to the notification system), or codes only.
7. **Approval** if discount > 50%, or audience > 10,000, or duration > 30 days.
8. **Results page**: shown, opened, redeemed, revenue, average discount, **incremental revenue** vs a holdout group that didn't get the offer, refunds and renewal rate of offer users later.

**Promo codes:** generate batches (e.g. 10,000 one-time codes for a partner) or custom codes (`MARIA30`); export CSV; see redemptions per code/partner (for paying influencers by performance). Apple offer codes and Google promo codes are created in their consoles (or via their APIs) and imported into the panel for tracking; web codes are created in Stripe from the panel.

### 3.6 Offer data model

```
offers(id, key, type, store_mapping jsonb, label_i18n jsonb, theme jsonb, segment_id, rules jsonb,
       window jsonb, budget jsonb, priority, status, created_by, approved_by, created_at)
user_offers(id, user_id, offer_id, status[available|shown|redeemed|expired|revoked],
       available_at, shown_at, expires_at, redeemed_at, platform, transaction_id)
promo_code_batches(id, offer_id, partner_name, kind[one_time|custom], store[apple|google|web],
       count, created_at)
promo_codes(id, batch_id, code, redeemed_by, redeemed_at)          -- web codes; store codes tracked by import
referrals(id, referrer_user_id, referred_user_id, code, status, reward_granted_at)
entitlement_grants(id, user_id, reason[support|scholarship|referral|b2b|promo], days,
       granted_by, revenuecat_ref, created_at, revoked_at)
```

### 3.7 Offer edge cases

| Case | Handling |
|---|---|
| User sees offer on iPhone, opens app on Android | Offers are tied to the user account; the eligibility engine picks the right store offer for the current platform. |
| Not eligible by Apple's rules (e.g. already used an intro offer) | Check eligibility through RevenueCat before showing; fall back to a promotional offer or no offer. |
| Price shown wrong currency | Always display prices from the store/RevenueCat SDK, never your own numbers. |
| Offer expired while paywall was open | Re-check on purchase; if expired, show the normal price politely. |
| Same person makes new accounts to get offers again | Store-level eligibility + device checks + max offers per device; promotional entitlements require account age. |
| Code leaked publicly (influencer code on a coupon site) | Per-code redemption caps, expiry, pause button. |
| Refund after redeeming offer | Webhook revokes entitlement; offer counted as refunded in stats. |
| Loyal full-price user sees a big discount ad | Exclude active subscribers from acquisition offers; consider loyalty offers for them. |
| Store rules forbid an offer type in some country | Platform/country rules in the offer; admin validation warns. |
| Too many overlapping offers | One-active-offer rule + priority. |
| Discount lowers long-term value | Measure renewal at full price after discounted year; stop offers that lose money. |

---

## 4. How all three systems connect

```
Learning engine ──events──▶ Journeys ──▶ Notification service ──▶ push / inbox / email
      ▲                         │                 ▲
      │                         ▼                 │
   App usage            Offer eligibility ────────┘ (offer messages)
      ▲                         │
      │                         ▼
   RevenueCat / Stripe ◀── Purchases ──▶ Webhooks ──▶ entitlements, offer status, stats
      ▲
      │
  Admin panel: creates templates, segments, campaigns, offers; approves; watches results
```

---

## 5. API endpoints (summary)

**Mobile app (`/v1`):**
- `POST /devices` (register push token, platform, locale, time zone) · `DELETE /devices/:id`
- `GET /notifications/inbox` · `POST /notifications/:id/read` · `POST /notifications/:id/opened`
- `GET /notifications/preferences` · `PUT /notifications/preferences`
- `GET /messages?trigger=app_open` (in-app messages) · `POST /messages/:id/seen`
- `GET /offers/active` · `POST /offers/:id/shown` · `POST /offers/:id/apple-signature` (signed promotional offer)
- `POST /promo/redeem` (web/entitlement codes) · `GET /referrals/me` · `POST /referrals/claim`

**Admin (`/admin/v1`, every route permission-checked and audited):**
- `users/*`, `subscriptions/*`, `content/*`, `skills/*`, `items/*`, `prompts/*`, `evals/*`, `reports/*`
- `segments` (CRUD + `/preview-count`), `templates` (CRUD + `/translate`, `/preview`), `campaigns` (CRUD + `/test-send`, `/submit`, `/approve`, `/pause`, `/cancel`, `/stats`), `journeys`
- `offers` (CRUD + `/submit`, `/approve`, `/pause`, `/stats`), `promo-batches`, `entitlement-grants`
- `orgs/*`, `config/*` (remote config, kill switches), `audit-log`, `admins/*` (roles)

**Webhooks (`/webhooks`):** `revenuecat`, `stripe`, `livekit`, `email-provider` (bounces, complaints), all signature-verified and deduplicated.

---

## 6. Build steps for Claude Code

Do these after Phase 3 (monetisation) of the Blueprint plan.

1. **Admin foundation:** `apps/admin` (React + Vite + shadcn/ui), admin auth (Google SSO + 2FA), roles and permissions tables, permission middleware, audit log middleware, layout with navigation.
2. **Users section:** search, profile page, actions (grant days, restore streak, log out everywhere, export, delete with approval).
3. **Dashboard:** KPIs, AI cost, latency, revenue (RevenueCat API), alerts.
4. **Content CMS:** scenarios, lessons, skill graph, items, personas, publish flow, versioning.
5. **Localization section** + L1 error library editor + glossary.
6. **AI quality:** prompt registry with rollout %, eval runs view, reported corrections queue, safety queue.
7. **Segments:** rule builder, live count, dynamic/snapshot, CSV upload.
8. **Notification core:** device tokens, preferences, templates (i18n + ICU), gatekeeper (consent, quiet hours, caps, dedupe), BullMQ queues, FCM sending via firebase-admin, email via provider, inbox, delivery/open tracking, invalid token cleanup.
9. **Automatic journeys:** onboarding, daily reminder (best time), streak protection, event prep, lapsed, trial/billing, cancellation.
10. **Manual campaigns UI:** audience → message → preview → test send → approval → schedule (local time) → send with pause/cancel → results; A/B variants; emergency stop.
11. **In-app messages** (banners, sheets, surveys) with triggers and frequency limits.
12. **Offers core:** offers table, eligibility engine (pure functions + tests), user_offers, RevenueCat sync, Apple promotional offer signing endpoint, Google developer-determined offers, Stripe coupons for web.
13. **Offer journeys:** onboarding offer, trial-ended save, cancellation save, win-back, upgrade; linked to notifications.
14. **Promo codes & referrals:** batches, custom codes, redemption, referral links with deep links, reward grants.
15. **Holdout groups and stats:** notification holdout, offer holdout, incremental revenue reports.
16. **B2B org admin portal** (separate role scope): seats, invites, team reports.
17. **Tests:** permission tests for every admin route, gatekeeper unit tests (time zones, DST, caps), eligibility tests, webhook idempotency tests, E2E for campaign send and offer redemption in sandbox.
