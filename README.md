# Voxa

An AI English speaking coach. Learners talk out loud with a patient coach who knows their goal, finds the 3 mistakes that matter most, and explains them in the learner's first language.

- **Mobile:** React Native (CLI, New Architecture, Hermes), TypeScript
- **API:** Node.js 22, Express 5, PostgreSQL 16 (Drizzle), Redis, BullMQ
- **Voice (Phase 1):** LiveKit with a streaming speech → LLM → speech pipeline

## Documentation

| Document                                                                                 | What it covers                                                              |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                                             | Full system design: services, data model, voice pipeline, security, scaling |
| [docs/adr/](docs/adr/)                                                                   | Architecture decision records                                               |
| [docs/ROADMAP.md](docs/ROADMAP.md)                                                       | Build phases and status                                                     |
| [docs/product/BLUEPRINT.md](docs/product/BLUEPRINT.md)                                   | Product, business model, edge cases                                         |
| [docs/product/LEARNING_ENGINE.md](docs/product/LEARNING_ENGINE.md)                       | Placement, skill graph, mastery, planning                                   |
| [docs/product/ADMIN_NOTIFICATIONS_OFFERS.md](docs/product/ADMIN_NOTIFICATIONS_OFFERS.md) | Admin panel, notifications, offers                                          |

## Repository layout

```
apps/
  api/        Express API and background worker
  agent/      Voice agent worker
  mobile/     React Native app (iOS + Android)
  admin/      Admin panel (React + Vite)
  web/        Website (voxa.app): landing page, privacy, terms, account deletion; store images
packages/
  shared/     API contracts (Zod), design tokens, CEFR helpers: used by api and mobile
  coach/      The coach's instructions, shared by the voice agent and text chat
  learning-engine/  Teaching logic: skill graph, placement, mastery, reviews, planner
docs/         Architecture, decisions, roadmap, product specs
```

## Getting started

Requirements: Node 22, pnpm 10 (`corepack enable`), Docker. For the app: Android Studio with an emulator, and on macOS Xcode with CocoaPods.

```bash
pnpm install
```

```bash
pnpm db:up
```

```bash
cp apps/api/.env.example apps/api/.env
```

```bash
pnpm db:migrate
```

Run the API and the worker (the worker sends emails; in development the sign-in code is printed in its log):

```bash
pnpm dev:api
```

```bash
pnpm dev:worker
```

### Voice conversations

Start LiveKit and the voice agent. The agent needs keys for speech-to-text (Deepgram), text-to-speech (Cartesia) and Claude:

```bash
pnpm livekit:up
```

```bash
cp apps/agent/.env.example apps/agent/.env
```

Fill in `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY` and `CARTESIA_VOICE_ID`, and set `AGENT_INTERNAL_API_KEY` to the same value as `INTERNAL_API_KEY` in `apps/api/.env`. For Claude, use `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. The API also calls Claude: the worker writes post-conversation feedback (`FEEDBACK_MODEL`) and the API scores spoken placement-test answers while the learner waits (`ASSESSMENT_MODEL`, `ASSESSMENT_EFFORT`, default `low`), so it needs the same Claude credentials. If Claude is unreachable during a test, answers get a rough local score so the test still finishes.

```bash
pnpm dev:agent
```

On a physical phone, set the API and LiveKit URLs to your computer's LAN address (`LIVEKIT_URL` in `apps/api/.env`, `apiUrl` in `apps/mobile/src/config.ts`).

Run the app:

```bash
pnpm mobile
```

```bash
pnpm --filter @voxa/mobile android
```

On iOS, install pods once with `cd apps/mobile/ios && bundle install && bundle exec pod install`, then run `pnpm --filter @voxa/mobile ios`.

### Plans and push on devices

Builds without these still run: the paywall says purchases are not set up, and push stays off.

- **RevenueCat:** create the products and offerings in App Store Connect, Play Console and RevenueCat (entitlements `pro` and `premium`). Put the public SDK keys in `revenueCat` in `apps/mobile/src/config`. In `apps/api/.env`, set `REVENUECAT_SECRET_KEY` (secret key, for the re-check after purchases) and `REVENUECAT_WEBHOOK_AUTH` (the same value you set as the webhook's Authorization header). Point the webhook at `POST /webhooks/revenuecat`.
- **Firebase Cloud Messaging:** add `apps/mobile/android/app/google-services.json` and `apps/mobile/ios/Voxa/GoogleService-Info.plist` (both gitignored). Enable the Push Notifications capability in Xcode and upload the APNs key to Firebase. In `apps/api/.env`, set `PUSH_PROVIDER=fcm` and `FIREBASE_SERVICE_ACCOUNT` (the service account JSON). With `PUSH_PROVIDER=log`, pushes are only logged.
- **Crash reports:** the same Firebase files turn on Crashlytics in release builds (`apps/mobile/firebase.json` keeps it off in debug). On iOS, add the Crashlytics run script from the React Native Firebase docs to upload dSYMs.
- **Google sign-in:** in Google Cloud, create OAuth clients for Android (package name and SHA-1 of the signing key), iOS and Web. Put the web client id in `apps/mobile/src/config/index.ts` (`google.webClientId`) and the iOS one in `google.iosClientId`, and add the reversed iOS client id as a URL scheme in Xcode. Set `GOOGLE_CLIENT_IDS` in `apps/api/.env` to the web client id. With it empty, the button is hidden and the API answers 503.
- **Parent consent links:** set `PUBLIC_API_URL` in `apps/api/.env` to the API's public address; parents' emails link there.
- Run `pnpm dev:worker`: it sends journeys and campaigns.

### Admin panel

Set `ADMIN_ENCRYPTION_KEY` in `apps/api/.env` (at least 32 random characters), then create the first admin:

```bash
pnpm --filter @voxa/api admin:create -- --email you@example.com --name "Your Name" --role super_admin
```

```bash
pnpm --filter @voxa/admin dev
```

Open http://localhost:5173, sign in with the emailed code (printed in the worker log in development), and scan the QR code with an authenticator app. Admins need it at every sign-in.

### Quality, load and launch

- AI evals (billed, opt-in): `pnpm --filter @voxa/api eval`. See [docs/EVALS.md](docs/EVALS.md).
- Load test: `pnpm --filter @voxa/api loadtest`. See [docs/LOAD_TESTING.md](docs/LOAD_TESTING.md).
- Website and store images: [apps/web/README.md](apps/web/README.md). Release, store listing and privacy labels: [docs/launch/](docs/launch/). Security review: [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

## Checks

```bash
pnpm exec prettier --check . && pnpm lint && pnpm typecheck && pnpm test
```

API tests need Postgres and Redis running (`pnpm db:up`). They use the `voxa_test` database and Redis database 15; create the database once with `docker compose exec postgres createdb -U voxa voxa_test`.

## API at a glance

| Method | Path                               | Purpose                                  |
| ------ | ---------------------------------- | ---------------------------------------- |
| POST   | `/v1/auth/email/request-code`      | Email a 6-digit sign-in code             |
| POST   | `/v1/auth/email/verify`            | Exchange the code for tokens             |
| POST   | `/v1/auth/refresh`                 | Rotate the refresh token                 |
| POST   | `/v1/auth/logout`                  | Revoke the session                       |
| GET    | `/v1/me`                           | Current user and learner profile         |
| PATCH  | `/v1/me/profile`                   | Update profile, complete onboarding      |
| POST   | `/v1/me/export`                    | Email the learner a copy of their data   |
| DELETE | `/v1/me`                           | Schedule account deletion (30-day grace) |
| POST   | `/v1/conversations/text`           | Start a text chat (coach writes first)   |
| POST   | `/v1/conversations/:id/messages`   | Send a text-chat message, get the reply  |
| POST   | `/v1/conversations/:id/end`        | End a text chat and prepare feedback     |
| GET    | `/v1/billing`                      | Plan, status and today's minutes         |
| POST   | `/v1/billing/refresh`              | Re-check the store after a purchase      |
| POST   | `/v1/billing/redeem`               | Redeem a promo code                      |
| GET    | `/v1/offers/active`                | The learner's current offer, if any      |
| GET    | `/v1/support/tickets`              | The learner's help requests and unread   |
| POST   | `/v1/support/tickets`              | Ask for help (topic, message, device)    |
| POST   | `/v1/support/tickets/:id/messages` | Reply in a help request                  |
| GET    | `/v1/notifications/inbox`          | Last 30 days of messages                 |
| PUT    | `/v1/notifications/preferences`    | Categories, reminder time, consent       |
| POST   | `/webhooks/revenuecat`             | RevenueCat events                        |
| ANY    | `/admin/v1/*`                      | Admin panel API (code + TOTP sessions)   |
| GET    | `/health/live`, `/health/ready`    | Liveness and readiness                   |
