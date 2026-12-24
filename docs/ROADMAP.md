# Roadmap

Status of each build phase. Details for each step are in [`product/BLUEPRINT.md`](product/BLUEPRINT.md) section 10, [`product/LEARNING_ENGINE.md`](product/LEARNING_ENGINE.md) section 14 and [`product/ADMIN_NOTIFICATIONS_OFFERS.md`](product/ADMIN_NOTIFICATIONS_OFFERS.md) section 6. Designs: the Voxa design canvas (87 boards).

Legend: ✅ done · 🟡 in progress · ⬜ not started

## Phase 0: Foundation

- ✅ System design (`docs/ARCHITECTURE.md`) and decision records
- ✅ Monorepo: pnpm workspaces, TypeScript, ESLint, Prettier, CI
- ✅ `packages/shared`: API contracts (Zod), design tokens, CEFR helpers
- ✅ API core: config, logging, errors, request ids, security headers, rate limiting
- ✅ Database: Drizzle schema + first migration (users, identities, OTP, refresh tokens, learner profiles)
- ✅ Auth: email code sign-in, JWT access tokens, rotating refresh tokens with reuse detection, sign-out
- ✅ Users: `GET/PATCH /v1/me`, onboarding answers
- ✅ Integration tests against real Postgres and Redis
- ✅ Mobile app shell: React Native CLI, navigation, theme from design tokens, API client with token refresh
- ✅ Mobile screens: animated splash, welcome, onboarding (first language, age, goal, daily time), email code sign-in, home, profile with sign-out and account deletion
- ✅ Mobile checks: typecheck, unit and screen tests, production JS bundles for Android and iOS build with Metro
- ✅ Every phone size: layout scales from 320 pt phones to tablets and foldables; short screens and large text scroll; a centred column on wide screens
- ✅ Open to every age: teen mode (under 18) and child mode (under 13) instead of an age block ([ADR 0008](adr/0008-open-to-every-age.md))
- ✅ Parental consent for under-13s: a parent says yes from an emailed link before the first conversation, and can withdraw or delete the account from the same page ([ADR 0011](adr/0011-completion-batch.md))
- ⬜ Stronger consent where the law asks for it (a card check or ID for COPPA "verifiable" consent; under-18s in India)
- ✅ Daily reminder time and quiet hours, chosen in notification settings
- ✅ Daily reminders scheduled on the phone (a week ahead, work offline, skip a day already practised); the server then skips its daily push for that phone
- ✅ Offline cache: the profile and recent screens are kept on the phone for 7 days and wiped on sign-out
- ✅ Google sign-in (one tap; joins the account with the same verified email); email codes stay as the backup
- ⬜ Google sign-in client ids filled in (`GOOGLE_CLIENT_IDS` on the API, `config.google` in the app)
- ⬜ Android/iOS native builds verified on devices (needs a Mac for iOS, Android SDK locally)

## Phase 1: Voice conversation end to end

- ✅ LiveKit setup, room token endpoint (`POST /v1/conversations`, agent dispatch in the token)
- ✅ Voice agent worker (`apps/agent`): Deepgram STT → Claude → Cartesia TTS, streaming, audio turn detection, interruptions, idle and time-limit handling
- ✅ Conversation screen with orb states, live captions, mute, end, countdown
- ✅ Session records and transcripts (agent reports through `/internal/v1`)
- ✅ Post-session feedback job → 3 corrections (with native-language explanations) → feedback screen
- ✅ In-call hints ("Help me answer"), done in Phase 2
- ✅ Text-chat fallback, done in Phase 4
- ⬜ Tested on real devices with real speech keys

## Phase 2: Learning engine ✅

- ✅ Skill graph (105 nodes, goal weights, prerequisites) + adaptive spoken placement test (Rasch IRT, 4–7 items, Claude-scored answers with a local fallback)
- ✅ Mastery tracking from conversation evidence, FSRS notebook of the learner's own mistakes, daily planner with a stated reason
- ✅ Voxa score and CEFR level, 14-day check-ins, Progress tab, confidence ratings, coach memory the learner can see and erase
- ✅ In-call hints and test progress/read-aloud card in the call screen
- ⬜ Tested with real speech keys on devices (placement timing and endpointing need tuning with real audio)

## Phase 3: Business and operations ✅

See [ADR 0006](adr/0006-business-operations.md).

- ✅ Plans (Free 5, Pro 30, Premium 60 minutes a day), RevenueCat webhooks and re-check, promo codes and gifted access, paywall with real prices, trial timeline and restore
- ✅ Push notifications (FCM) through one gatekeeper: consent, teen mode, quiet hours, daily and marketing caps, fatigue, holdout; 30-day inbox; notification settings; hourly journeys (first session, daily reminder, reviews due, streak, lapsed, check-in, trial ending, billing problem)
- ✅ Offers: eligibility rules, one honest countdown per learner, store offer mapping, free-access offers, win-back after a subscription ends
- ✅ Admin panel (`apps/admin`): email code + TOTP, roles, masked PII with reveal-with-reason, users, gifts and blocks, offers and promo codes, segmented campaigns with test send, approval and emergency stop, read-only content, append-only audit log
- ⬜ Tested on devices with real RevenueCat, App Store, Play and Firebase setup
- ⬜ Deferred: content editing, localised notifications, AI quality tooling, experiments and feature flags, B2B seats, referrals, Stripe web checkout, Google Workspace SSO for admins, in-app messages, A/B campaign variants, scheduled and local-time campaigns, impersonation

## Phase 4: Hardening and launch

See [ADR 0007](adr/0007-hardening-and-launch.md).

- ✅ Text chat with the same coach when the learner can't speak (feedback, streaks and plan minutes as for calls)
- ✅ AI eval sets for feedback, placement scoring and the coach (voice and text), with code graders tested in CI and an opt-in runner ([EVALS.md](EVALS.md))
- ✅ HTTP load test and baseline; voice load-test plan ([LOAD_TESTING.md](LOAD_TESTING.md))
- ✅ Security review with fixes ([SECURITY_REVIEW.md](SECURITY_REVIEW.md)); weekly dependency audit; admin CSP; Android release signing
- ✅ Store listing text, privacy labels and Data safety answers, release and staged-rollout runbook ([launch/](launch/))
- ✅ Support: help centre with searchable answers, requests from the app (and "Report a problem" on feedback), a support queue in the admin panel, AI-drafted replies a person checks and sends ([ADR 0009](adr/0009-support.md))
- ✅ Support: insert a help-centre answer into a reply
- ⬜ Support: email channel into the queue, satisfaction rating, help in other languages
- ✅ Privacy: learners email themselves a copy of all their data; accounts are deleted for good once the 30-day grace period ends (daily job, RevenueCat copy included)
- ✅ App review account: a fixed sign-in code for one email while the app is in review ([STORE_LISTING.md](launch/STORE_LISTING.md#app-review-notes-apple))
- ✅ Offer notices held back by quiet hours are sent the next morning
- ✅ Streak freezes (1 a month on Free, 2 on Pro and Premium, used automatically) and a welcome-back screen after a streak ends ([ADR 0010](adr/0010-learner-moments.md))
- ✅ Session summary (streak, how much you talked, "Review fixes") and streak milestone celebrations with an optional share
- ✅ Purchase success with what the plan really includes; payment-problem screen with store links; manage and cancel (an optional reason, never hidden)
- ✅ Scenario detail (task, phrases to try, who you'll talk with) and one search for conversations, notebook and help
- ✅ Tap a word: pronunciation, stress, meaning, translation and example, cached per word; save it to the notebook
- ✅ Choose your coach (Maya, Arjun, Grace): own name, manner and voice in calls, text chat and the app
- ⬜ Hear a coach's voice before choosing; "Say it" for a word (needs audio samples or on-device speech)
- ✅ Voice load test client: simulated learners play recorded speech and time the coach's replies ([LOAD_TESTING.md](LOAD_TESTING.md))
- ✅ Crash reporting (Firebase Crashlytics): no personal data, a friendly error screen instead of a blank app
- ⬜ Run the voice load test on staging and record the results
- ✅ Website for voxa.app: landing page, privacy policy, terms and account deletion page, with claims checked against the app in tests ([apps/web](../apps/web/README.md))
- ✅ Store images: six screenshots for Google Play and two iPhone sizes, the feature graphic and the icon, rendered from one HTML file
- ⬜ Legal review of the privacy policy and terms, with the company details filled in
- ⬜ Launch blockers that need a person: legal advice on children's data, penetration test, real keys and store setup ([RELEASE.md](launch/RELEASE.md))
- ⬜ Soft launch in 1–2 countries, then staged rollout
