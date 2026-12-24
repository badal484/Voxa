# Voxa system architecture

Version 1 · December 2026 · Status: foundation being built

This document is the technical map of Voxa. Product decisions live in [`docs/product/`](product/); this file says how the system is built to deliver them. Every major choice has an Architecture Decision Record in [`docs/adr/`](adr/).

**Contents**

1. Goals and constraints
2. System overview
3. Repository layout
4. Mobile app (React Native CLI)
5. API server (Node.js + Express)
6. Real-time voice pipeline
7. Learning engine
8. Data model
9. Background jobs
10. Notifications and offers
11. Payments and entitlements
12. Admin panel
13. Security and privacy
14. Reliability, scaling and cost
15. Observability
16. Environments, CI/CD and releases
17. Testing strategy
18. Build order

---

## 1. Goals and constraints

| Goal             | Target                                                        | Why it matters                                   |
| ---------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| Voice reply time | p95 under 800 ms from end of speech to first audio            | Slower than this feels like talking to a machine |
| App start        | Under 2 s to an interactive Home on a mid-range Android       | Most users are on ₹10–20k phones                 |
| AI cost          | Under $2.20 per paid user per month                           | Keeps the business healthy at regional prices    |
| Availability     | 99.9% for API, graceful offline mode for the app              | A broken streak because of us breaks trust       |
| Privacy          | Recordings auto-delete after 90 days by default; never sold   | Voice is personal data                           |
| Global           | 40+ native languages, right-to-left support, regional pricing | The product is for the world, not one market     |

**Hard constraints**

- Mobile uses **React Native CLI**, not Expo. New Architecture only (Fabric + TurboModules), Hermes.
- Backend is **Node.js + Express** with TypeScript.
- Payments go through Apple and Google stores on mobile (required by their rules); web checkout uses Stripe or Razorpay.
- Children under 13 need a parent-created account; 13–17 get teen mode (no offers, no public sharing).

## 2. System overview

```mermaid
flowchart LR
  subgraph Clients
    M[Mobile app<br/>React Native CLI]
    W[Website + web checkout]
    A[Admin panel]
  end

  subgraph Edge
    CDN[CDN / WAF]
    LK[LiveKit<br/>WebRTC media server]
  end

  subgraph Core["Core services (Node.js)"]
    API[API server<br/>Express]
    AG[Voice agent workers<br/>@livekit/agents]
    WK[Job workers<br/>BullMQ]
  end

  subgraph Data
    PG[(Postgres + pgvector)]
    RD[(Redis)]
    S3[(Object storage<br/>recordings, exports)]
  end

  subgraph Providers
    STT[Speech-to-text]
    LLM[LLM]
    TTS[Text-to-speech]
    PAY[App Store / Play / Stripe<br/>via RevenueCat]
    PUSH[FCM / APNs]
    MAIL[Email]
  end

  M -->|HTTPS JSON| CDN --> API
  W --> CDN
  A --> CDN
  M <-->|WebRTC audio| LK
  LK <--> AG
  AG --> STT & LLM & TTS
  AG -->|session events| API
  API --> PG & RD
  WK --> PG & RD & S3
  API --> RD
  RD -->|queues| WK
  PAY -->|webhooks| API
  WK --> PUSH & MAIL
```

**Three runtime processes.** The API server and the job workers live in `apps/api` and share modules. The voice agent is its own app, `apps/agent`, with no database access: it reads the learner's context from the API and reports the finished session back through internal endpoints (`/internal/v1`, service key). See ADR 0005.

| Process  | Entry point              | Scales with               |
| -------- | ------------------------ | ------------------------- |
| `api`    | `apps/api/src/server.ts` | HTTP requests             |
| `worker` | `apps/api/src/worker.ts` | Queue depth               |
| `agent`  | `apps/agent/src/main.ts` | Concurrent voice sessions |

This is a **modular monolith**: clear module boundaries now, the option to split a module into its own service later only if it needs to scale or deploy differently. Microservices on day one would slow a small team down for no gain.

## 3. Repository layout

```
voxa/
├── apps/
│   ├── api/            Express API and job workers
│   ├── agent/          Voice agent worker (LiveKit Agents + Claude)
│   ├── mobile/         React Native CLI app (iOS + Android)
│   └── admin/          Admin panel (React + Vite)
├── packages/
│   ├── shared/         Zod schemas, API types, design tokens, CEFR helpers
│   └── learning-engine/ pure TS: skill graph, IRT placement, mastery, FSRS, planner
├── docs/
│   ├── ARCHITECTURE.md this file
│   ├── ROADMAP.md      build phases with status
│   ├── adr/            architecture decision records
│   └── product/        blueprint, learning engine, admin/notifications/offers
├── infra/              Docker, deployment manifests
└── .github/workflows/  CI
```

- **pnpm workspaces** with `node-linker=hoisted` so React Native's Metro bundler and native build tools find packages normally (see [ADR 0002](adr/0002-monorepo-pnpm-hoisted.md)).
- **`packages/learning-engine` is pure logic** (no I/O): the API stores its state and calls it. Everything there is unit-tested with simulated learners, so teaching rules change without touching HTTP or SQL.
- **`packages/coach` holds the coach's instructions**, shared by the voice agent and the API's text chat, so both speak with one voice ([ADR 0007](adr/0007-hardening-and-launch.md)).
- **`packages/shared` is the contract.** Every request and response body is a Zod schema there. The API validates with it; the app gets the same TypeScript types. Change a field once, both sides see it at compile time.

## 4. Mobile app (React Native CLI)

### 4.1 Stack

| Concern      | Choice                                                     |
| ------------ | ---------------------------------------------------------- |
| Framework    | React Native (latest stable, New Architecture, Hermes)     |
| Navigation   | React Navigation 7 (native stack + bottom tabs)            |
| Server data  | TanStack Query (caching, retries, offline persistence)     |
| App state    | Zustand (small, explicit stores)                           |
| Fast storage | react-native-mmkv (settings, query cache)                  |
| Offline data | op-sqlite (notebook, drill packs, pending uploads)         |
| Secrets      | react-native-keychain (refresh token)                      |
| Animation    | Reanimated 4, Skia (orb, waveform), Rive (coach character) |
| Voice        | @livekit/react-native + WebRTC                             |
| Push         | Firebase Messaging + Notifee                               |
| Payments     | RevenueCat (react-native-purchases)                        |
| Config       | react-native-config with dev / staging / prod flavours     |
| Crashes      | Sentry                                                     |
| i18n         | i18next with ICU plurals; RTL via `I18nManager`            |

### 4.2 Structure

```
apps/mobile/src/
├── app/            App root, providers, navigation container
├── navigation/     stacks, tabs, linking (deep links)
├── features/       one folder per feature: onboarding, home, practice,
│                   conversation, feedback, notebook, progress, profile, paywall
├── components/     shared UI built on the design tokens
├── theme/          tokens from packages/shared + light/dark themes
├── services/       api client, auth, storage, analytics, voice
├── stores/         Zustand stores
└── i18n/           translations
```

Feature folders own their screens, hooks and local components. Shared UI only moves to `components/` when two features need it.

### 4.3 Key flows

- **Auth:** access token (15 min) in memory, refresh token (30 days, rotating) in Keychain. The API client refreshes once on a 401 and retries; a second 401 signs the user out.
- **Offline:** TanStack Query cache persisted to MMKV, so Home and Progress open instantly. Drills, notebook review and shadowing work offline from op-sqlite; results queue locally and sync when back online.
- **Conversation:** the app asks the API for a LiveKit room token, joins the room, and streams microphone audio. All AI work happens server-side, so prompts and keys never ship in the app.

### 4.4 Performance budget

- JS bundle under 4 MB; images as WebP; lazy-load heavy features (conversation, paywall).
- 60 fps on animations: all motion on the UI thread through Reanimated worklets.
- Android: 16 KB page-size compatible native libraries; iOS: privacy manifest included.

## 5. API server (Node.js + Express)

### 5.1 Stack

| Concern                    | Choice                                                  |
| -------------------------- | ------------------------------------------------------- |
| Runtime                    | Node.js 22 LTS, TypeScript (strict), ESM                |
| HTTP                       | Express 5 (native async error handling)                 |
| Validation                 | Zod schemas from `packages/shared`                      |
| Database                   | Postgres 16 + pgvector, Drizzle ORM + SQL migrations    |
| Cache, rate limits, queues | Redis 7, BullMQ                                         |
| Logs                       | pino (JSON, request id on every line, secrets redacted) |
| Security headers           | helmet, strict CORS allow-list                          |
| Tests                      | Vitest + Supertest against real Postgres and Redis      |

### 5.2 Layers

```
route  →  validate (zod)  →  controller  →  service  →  repository (drizzle)  →  Postgres
                                   │
                                   └── emits domain events → BullMQ jobs
```

- **Routes** only map URLs to handlers and attach middleware.
- **Services** hold business rules and never touch `req`/`res`, so they can be reused by the agent and worker processes.
- **Errors** are typed (`AppError` with a stable `code`, HTTP status and safe message). One error middleware turns them into the shared error shape: `{ error: { code, message, requestId, details? } }`.

### 5.3 Module map

| Module          | Owns                                                                           | Phase |
| --------------- | ------------------------------------------------------------------------------ | ----- |
| `health`        | liveness and readiness (DB + Redis checks)                                     | 0     |
| `auth`          | email OTP, Apple/Google sign-in, tokens, sessions                              | 0     |
| `users`         | account, profile, onboarding answers, settings                                 | 0     |
| `learning`      | mastery, notebook (FSRS), planner, progress, memory                            | 2     |
| `assessments`   | placement test and check-ins (adaptive, scored)                                | 2     |
| `conversation`  | room tokens, session records, transcripts                                      | 1     |
| `feedback`      | corrections, notebook, spaced repetition                                       | 1–2   |
| `progress`      | scores, check-ins, streaks, certificates                                       | 2     |
| `billing`       | RevenueCat webhooks, entitlements, daily allowance, promo codes                | 3     |
| `notifications` | devices, preferences, gatekeeper, inbox, journeys                              | 3     |
| `offers`        | eligibility, per-learner offers, claim, win-back                               | 3     |
| `admin`         | admin auth (code + TOTP), roles, audit log, users, offers, campaigns, segments | 3     |

### 5.4 API conventions

- Base path `/v1`. Breaking changes get `/v2`; old versions live 6 months after a forced app update.
- JSON only, `camelCase` fields, ISO 8601 UTC timestamps, UUID v7 ids (time-sortable).
- Cursor pagination: `?cursor=…&limit=…` → `{ items, nextCursor }`.
- Idempotency: `Idempotency-Key` header on purchase-related and session-ending POSTs, stored in Redis for 24 h.
- Every response carries `x-request-id`.

## 6. Real-time voice pipeline

The heart of the product. Full design in [ADR 0003](adr/0003-voice-cascaded-pipeline.md).

```mermaid
sequenceDiagram
  participant App
  participant API
  participant LK as LiveKit
  participant Agent as Voice agent
  participant STT
  participant LLM
  participant TTS

  App->>API: POST /v1/conversations (scenario)
  API-->>App: roomToken, sessionId
  App->>LK: join room, publish mic
  LK->>Agent: dispatch job (sessionId)
  Agent->>API: load learner context (level, goals, memory, errors)
  loop each turn
    App->>LK: audio
    LK->>Agent: audio frames
    Agent->>STT: stream audio
    STT-->>Agent: partial + final transcript
    Note over Agent: turn detector decides the learner finished
    Agent->>LLM: stream reply (persona + coach rules)
    LLM-->>Agent: tokens
    Agent->>TTS: stream sentences as they complete
    TTS-->>Agent: audio
    Agent->>LK: audio
    LK->>App: coach voice
  end
  Agent->>API: session ended (transcript, timings)
  API->>API: queue feedback job
```

**Why cascaded (STT → LLM → TTS) and not a single speech-to-speech model by default:** cascaded costs roughly $0.01–0.03 per minute against several times that for realtime speech models, gives us the transcript we need for corrections anyway, and lets us swap any provider. Speech-to-speech is kept for the Premium tier.

**Latency budget (p95):** turn detection 200 ms · STT final 150 ms · LLM first sentence 250 ms · TTS first audio 150 ms · network 50 ms = **800 ms**.

**Tricks that keep it fast:** stream every stage; start TTS on the first complete sentence; keep prompts short with cached system prefixes; regional agent workers close to users; filler audio ("Mm-hmm") if the LLM is slow.

**Failure handling:** if a provider fails or is slow, the agent switches to a fallback provider mid-session; if voice can't work (no microphone permission, a failed call, or the learner can't talk), the app offers text chat with the same coach and scenario.

**Text chat** is a conversation session with `mode = 'text'`: `POST /v1/conversations/text` opens it with the coach's first line, and `POST /v1/conversations/:id/messages` sends one message and returns the reply (one Claude call, saved with a compare-and-set on the transcript so double sends can't interleave). `POST /v1/conversations/:id/end`, the time limit, and the worker's 20-minute idle sweep all end it through the same completion path as calls, so feedback, review cards, streaks and plan minutes work unchanged.

**Corrections are not done live.** During the conversation the coach only keeps the talk flowing (with gentle recasts). After the session, a worker job analyses the full transcript with a stronger model and produces the 3 most useful fixes. This keeps live replies fast and corrections accurate.

## 7. Learning engine

Specified in full in [`LEARNING_ENGINE.md`](product/LEARNING_ENGINE.md). The technical shape:

| Part                         | Implementation                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Skill graph                  | ~600 CEFR "can-do" skills as rows in `skills`, with prerequisite edges                                                |
| Placement                    | Adaptive test using item response theory; items in `assessment_items` with difficulty and discrimination              |
| Mastery                      | Per-skill estimate (Bayesian knowledge tracing) in `skill_mastery`, updated after every scored attempt                |
| Memory                       | FSRS spaced repetition (`ts-fsrs`) for notebook items in `review_cards`                                               |
| Planner                      | Service that scores candidate activities by goal fit, due reviews, weak skills, and predicted success (target 70–85%) |
| Native-language intelligence | `l1_error_patterns` table: typical mistakes per first language, used to prioritise and explain                        |
| Coach memory                 | Facts about the learner (`learner_memories`) with embeddings in pgvector for recall                                   |

The engine is pure TypeScript functions over data, with unit tests per algorithm, so it can run in the API, the agent and workers alike.

## 8. Data model

Core tables (Phase 0 tables are created by the first migration; others arrive with their phase).

```mermaid
erDiagram
  users ||--o| learner_profiles : has
  users ||--o{ auth_identities : "signs in with"
  users ||--o{ refresh_tokens : has
  users ||--o{ devices : owns
  users ||--o{ conversation_sessions : runs
  conversation_sessions ||--o{ corrections : produces
  users ||--o{ review_cards : reviews
  users ||--o{ skill_mastery : tracks
  skills ||--o{ skill_mastery : "measured by"
  users ||--o{ score_snapshots : earns
  users ||--o{ learner_memories : "remembered as"
  users ||--o| entitlements : holds
```

| Table                                                  | Phase | Notes                                                                                                         |
| ------------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------- |
| `users`                                                | 0     | id, email (unique, lower-cased), status, role, timestamps, soft delete with 30-day grace                      |
| `auth_identities`                                      | 0     | provider (email/apple/google) + subject; one user can link several                                            |
| `otp_codes`                                            | 0     | hashed code, attempts, expiry; also rate-limited in Redis                                                     |
| `refresh_tokens`                                       | 0     | hashed token, family id for rotation and reuse detection, device info                                         |
| `learner_profiles`                                     | 0     | first language, age band, goal, job, daily minutes, reminder time, coach, correction style, CEFR level, score |
| `devices`                                              | 3     | push tokens per platform, app version, locale, timezone                                                       |
| `conversation_sessions`                                | 1     | scenario, timings, transcript pointer, minutes, status                                                        |
| `corrections`                                          | 1     | original, corrected, explanation (per language), skill, error pattern                                         |
| `review_cards`                                         | 2     | FSRS state per notebook item                                                                                  |
| `skills`, `skill_edges`, `skill_mastery`               | 2     | the skill graph and per-user mastery                                                                          |
| `assessment_items`, `assessment_attempts`              | 2     | placement and check-in tests                                                                                  |
| `score_snapshots`                                      | 2     | score history for Progress and certificates                                                                   |
| `learner_memories`                                     | 2     | coach memory facts + embedding vector                                                                         |
| `entitlements`, `purchase_events`                      | 3     | current access + append-only store events                                                                     |
| `notification_*`, `campaigns`, `offers`, `promo_codes` | 3     | see ADMIN_NOTIFICATIONS_OFFERS.md                                                                             |
| `admin_users`, `audit_log`                             | 3     | separate from learner users; audit log is append-only                                                         |

**Rules:** UUID v7 primary keys; `created_at`/`updated_at` everywhere; money as integer minor units + currency; all times UTC with the user's IANA timezone stored on the profile; personal data columns listed in a data map for export and deletion.

**Storage of audio:** recordings go to object storage under `recordings/{userId}/{sessionId}/…`, encrypted at rest, with a lifecycle rule that deletes after 90 days unless the user opts to keep them.

## 9. Background jobs

BullMQ queues on Redis, processed by the `worker` process.

| Queue         | Jobs                                                                                                                         | Retry policy                                                            |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `email`       | OTP, receipts, weekly letter                                                                                                 | 5 tries, exponential backoff                                            |
| `feedback`    | analyse session transcript → corrections                                                                                     | 3 tries; dead-letter for review                                         |
| `learning`    | update mastery, re-plan, schedule reviews                                                                                    | 5 tries                                                                 |
| `campaigns`   | admin campaign sends, 200 per batch                                                                                          | 3 tries; re-checks status per batch                                     |
| `journeys`    | hourly journey run (cron, minute 3)                                                                                          | repeatable; at most one optional message per learner per hour           |
| `privacy`     | (planned) large exports; today exports are emailed at once and deletion runs on `maintenance`                                | 10 tries, alert on failure                                              |
| `maintenance` | expire OTPs, prune tokens, close idle text chats; daily: delete accounts past the 30-day grace (and their RevenueCat record) | cron-style repeatable jobs; a RevenueCat failure waits for the next run |

Jobs are idempotent (safe to run twice) and carry the request id that caused them, so logs connect end to end.

## 10. Notifications and offers

Detailed in [`ADMIN_NOTIFICATIONS_OFFERS.md`](product/ADMIN_NOTIFICATIONS_OFFERS.md). Architecturally:

- Every notification, automatic or manual, passes one **gatekeeper** service: consent, quiet hours in the user's timezone, daily caps, teen-mode rules, and de-duplication. Nothing calls FCM directly.
- **Journeys** are a pure function (`journeyMessages`) over a per-learner snapshot, run hourly by the worker (see [ADR 0006](adr/0006-business-operations.md)).
- **Campaigns** over 1,000 people need a second admin's approval and can be stopped mid-send (batches check a kill switch).
- **Offers** are rules evaluated by an eligibility service, then mapped to store features (Apple promotional/win-back offers, Google Play developer-determined offers, Stripe coupons).

## 11. Payments and entitlements

- RevenueCat handles receipts for App Store and Google Play (Stripe web checkout is deferred); its webhooks and a REST re-check after each purchase update `subscriptions`. Promo codes and admin gifts are `access_grants`.
- The API, not the app, decides access: `BillingService.entitlement` merges both, and conversations check the daily allowance (`PLAN_LIMIT_REACHED`).
- Webhooks are verified, stored in `webhook_events`, and processed idempotently by event id; older events never overwrite newer state.
- Grace periods and billing retry follow store rules, so a failed payment never cuts access instantly.

## 12. Admin panel

`apps/admin`, a React + Vite single-page app talking to `/admin/v1/*` routes.

- Separate admin accounts with an emailed code **plus** mandatory TOTP (Google Workspace SSO and security keys are deferred). Opaque sessions: 30 minutes idle, 12 hours at most.
- Role-based permissions checked server-side on every route; sensitive actions (listen to a recording, mass campaign, delete user) need a reason and/or a second approver.
- Every admin action writes to `admin_audit_log`, made append-only by a database trigger. PII is masked unless revealed with a reason.
- **Support** (`modules/support`, [ADR 0009](adr/0009-support.md)): learners write from the app's help centre; the team answers from the Support queue with optional AI drafts that a person edits and sends. Replies notify the learner outside quiet hours.

## 13. Security and privacy

| Area         | Measure                                                                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth         | Short-lived JWT access tokens (15 min, EdDSA or HS256 with rotation-ready key ids), rotating refresh tokens with reuse detection (a reused token revokes the whole family) |
| OTP          | 6 digits, hashed with a server secret, 10-minute expiry, max 5 attempts, per-email and per-IP rate limits                                                                  |
| Transport    | TLS everywhere; certificate pinning considered for the app in Phase 4                                                                                                      |
| Data at rest | Postgres and object storage encrypted; refresh tokens and OTPs stored only as hashes                                                                                       |
| Input        | Every body, query and param validated by Zod; request size limits; parameterised SQL through Drizzle                                                                       |
| Secrets      | Environment variables from the platform's secret manager; never in the repo or the app                                                                                     |
| AI safety    | System prompts and keys only on the server; output filters for harmful content; teen mode tightens topics                                                                  |
| Privacy laws | GDPR, India DPDP, COPPA-style parent consent: data export, deletion with 30-day grace, consent records                                                                     |
| Abuse        | Rate limits per IP and per user (Redis), bot checks on OTP, fair-use limits on AI minutes                                                                                  |

## 14. Reliability, scaling and cost

- **Stateless API** behind a load balancer; scale horizontally. Sessions live in tokens and Redis, never in process memory.
- **Postgres:** one primary, read replica for analytics and admin reports; PgBouncer for connection pooling; indexes defined with each migration.
- **Voice agents** scale on concurrent sessions per region (India, Brazil, US, EU first).
- **Graceful degradation:** provider fallbacks for STT/LLM/TTS; app offline mode; feature flags to switch off expensive features under load.
- **Cost controls:** route by tier and region (cheaper models where quality allows), cache prompt prefixes, cap free minutes, track AI cost per user per day.

## 15. Observability

- **Logs:** pino JSON with `requestId`, `userId` (when known), and module; secrets and personal fields redacted.
- **Metrics:** request rate, errors, latency per route; voice latency per stage; queue depth; AI cost per minute.
- **Tracing:** OpenTelemetry across API → queue → worker → providers.
- **Alerts:** voice p95 > 1 s for 5 min, error rate > 1%, queue backlog, provider failure rate, payment webhook failures.
- **Product analytics:** event stream (PostHog or similar) with a strict event schema in `packages/shared`.

## 16. Environments, CI/CD and releases

| Environment  | Purpose                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------- |
| `local`      | Docker Compose: Postgres (pgvector) + Redis; API with hot reload; app on simulator/device |
| `staging`    | Mirrors production with test payment sandboxes; every merge to `main` deploys here        |
| `production` | Tagged releases only                                                                      |

- **CI (GitHub Actions):** install → lint → typecheck → unit and integration tests (Postgres + Redis services) for every pull request.
- **Mobile releases:** Fastlane lanes for TestFlight and Play internal testing; staged rollouts (1% → 10% → 50% → 100%); over-the-air JS updates for fixes that don't touch native code.
- **Database migrations** run as a separate release step before new API code; always backward compatible for one release (expand → migrate → contract).

## 17. Testing strategy

| Level                 | Tooling                                        | What                                                                                                              |
| --------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Unit                  | Vitest                                         | Services, learning algorithms, validators                                                                         |
| Integration           | Vitest + Supertest, real Postgres + Redis      | Every API route, auth flows, webhooks                                                                             |
| Mobile unit/component | Jest + React Native Testing Library            | Components, stores, hooks                                                                                         |
| End-to-end            | Maestro                                        | Onboarding, conversation start, purchase (sandbox)                                                                |
| AI evals              | `apps/api/evals` (code graders + Claude judge) | Correction accuracy, over-correction, scoring, coach behaviour; run on every prompt change ([EVALS.md](EVALS.md)) |
| Load                  | autocannon; LiveKit `lk load-test`             | API and voice concurrency before launch ([LOAD_TESTING.md](LOAD_TESTING.md))                                      |

## 18. Build order

See [`ROADMAP.md`](ROADMAP.md) for live status. In short: **Phase 0** foundation (this repo setup, auth, profiles, app shell) → **Phase 1** voice conversation end to end → **Phase 2** learning engine → **Phase 3** payments, notifications, admin → **Phase 4** hardening and launch.
