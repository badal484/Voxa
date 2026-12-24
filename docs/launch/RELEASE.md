# Release and staged rollout

How a version of Voxa goes from `main` to every learner, and how to stop it if something goes wrong. The plan is a soft launch in one or two countries, watching the numbers weekly, and widening only when they hold. The blueprint's Phase 4 explains why.

## Before the first public release

These are one-off tasks, and they block launch.

- [ ] Legal advice on children's data for each launch country. Voxa is open to every age, with teen and child mode and email consent from a parent for under-13s; check that it is enough in each country (see [PRIVACY_LABELS.md](PRIVACY_LABELS.md#open-questions-before-launch)).
- [ ] Production keys:
  - [ ] RevenueCat SDK keys in `apps/mobile/src/config`, store products and offerings set up
  - [ ] `google-services.json` and `GoogleService-Info.plist` (push and crash reports)
  - [ ] Google sign-in OAuth client ids: `GOOGLE_CLIENT_IDS` on the API, `config.google` in the app, the iOS URL scheme
  - [ ] `PUBLIC_API_URL` (parents' consent links) and a test of the parent's page from a real email
  - [ ] APNs key in Firebase
  - [ ] the API's `.env` values from the hosting secret store
- [ ] Android upload key: create one, enrol in Play App Signing, and set the four properties below.
- [ ] iOS: in Xcode, set the signing team, turn on the Push Notifications capability, and register the App ID.
- [ ] The website is live at voxa.app, with clean URLs so `/terms`, `/privacy` and `/delete-account` work ([apps/web](../../apps/web/README.md)).
- [ ] Privacy policy and terms: fill in every `[bracketed]` placeholder (company name, address, hosting provider, governing law, publication date), and have a lawyer review both for each launch country.
- [ ] The App Store link on the website, once the app has an App Store ID (it says "Coming soon" until then).
- [ ] Store screenshots checked against the real app on a phone ([STORE_LISTING.md](STORE_LISTING.md#screenshots)).
- [ ] A review account for Apple and Google: set `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE`, finish onboarding, grant Pro, and remove the settings after approval ([STORE_LISTING.md](STORE_LISTING.md#app-review-notes-apple))
- [ ] External penetration test, plus the production settings in [SECURITY_REVIEW.md](../SECURITY_REVIEW.md#before-launch).
- [ ] Load tests on staging ([LOAD_TESTING.md](../LOAD_TESTING.md)), including the voice step-up. Write the numbers down.
- [ ] Crash reports arrive: after adding the Firebase files, force a test crash in a release build and check it shows in Crashlytics (iOS also needs the dSYM upload script).
- [ ] Each provider's retention settings checked (Anthropic, Deepgram, Cartesia, LiveKit).

### Android upload key

Create it once, keep it in a password manager, and never commit it:

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore voxa-upload.jks -alias voxa-upload -keyalg RSA -keysize 2048 -validity 10000
```

Then add these four lines to `~/.gradle/gradle.properties`. In CI, set them as `ORG_GRADLE_PROJECT_VOXA_UPLOAD_STORE_FILE` and so on.

```
VOXA_UPLOAD_STORE_FILE=/absolute/path/voxa-upload.jks
VOXA_UPLOAD_STORE_PASSWORD=...
VOXA_UPLOAD_KEY_ALIAS=voxa-upload
VOXA_UPLOAD_KEY_PASSWORD=...
```

Without them, release builds are signed with the debug key: fine on a device, rejected by Play.

## Every release

1. **Freeze** `main`. CI must be green: format, lint, typecheck, tests, the Android bundle and the admin build.
2. **AI quality:** run `pnpm --filter @voxa/api eval -- --repeat 3` and meet the targets in [EVALS.md](../EVALS.md#targets-for-launch). Do this whenever prompts or models changed.
3. **Versions:** bump `versionCode` (by +1) and `versionName` in `apps/mobile/android/app/build.gradle`, and `CURRENT_PROJECT_VERSION` and `MARKETING_VERSION` in Xcode. Use the same `x.y.z` on both platforms.
4. **Server first:** deploy the API and worker, and run migrations before the new API starts. Keep migrations additive (new columns with defaults; drop or rename only one release later), so the current app keeps working against the new server. Never ship an app that needs a server change that hasn't been deployed.
5. **Build:**

   ```bash
   cd apps/mobile/android && ./gradlew bundleRelease
   ```

   For iOS, archive in Xcode (Product → Archive) and upload.

6. **Test builds:** Play internal testing and TestFlight, for the team, for at least two days. On real devices, check:
   - sign-in
   - a voice call end to end, then feedback
   - text chat
   - a sandbox purchase, then restore
   - a push notification, then its deep link
   - delete account
7. **Staged rollout** (below).
8. **Tag** the release in git (`v1.2.0`) and note what changed.

## Staged rollout

| Step | Google Play                     | App Store                                                                     | Wait at least |
| ---- | ------------------------------- | ----------------------------------------------------------------------------- | ------------- |
| 1    | 5% of the soft-launch countries | Phased release on (Apple's fixed 7-day ramp: 1%, 2%, 5%, 10%, 20%, 50%, 100%) | 2 days        |
| 2    | 20%                             | (automatic)                                                                   | 2 days        |
| 3    | 50%                             | (automatic)                                                                   | 2 days        |
| 4    | 100%                            | 100%                                                                          | —             |

Soft launch first: choose one or two countries where the target learners are, such as India or Brazil. Stay there for at least four weeks before adding more countries.

### Stop the rollout if

- crash-free sessions fall below 99.5% (store consoles), or
- more than 3% of voice calls end with `agent_error` or `agent_lost` (query `conversation_sessions`), or
- p95 coach response time goes over 2 seconds, or the API's p99 over 1 second, or
- the share of feedback that fails or is skipped doubles against the last release, or
- refund requests or one-star reviews mention the same problem more than a few times.

**How to stop:**

- Play Console: _Halt rollout_.
- App Store Connect: _Pause Phased Release_ (it pauses for up to 30 days).
- Then fix forward with a new version. Stores don't allow rolling back to an older build.

### Server-side brakes (no app release needed)

| Problem                        | Brake                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Voice costs or provider limits | Lower `CONVERSATIONS_PER_DAY` or `CONVERSATION_MAX_MINUTES`                                                                        |
| A bad campaign or a push bug   | Campaigns → _Emergency stop_ in the admin panel, or `PUSH_PROVIDER=log` to stop all pushes                                         |
| A bad offer                    | Admin panel → Offers → _Pause_                                                                                                     |
| A model problem                | Point `TEXT_COACH_MODEL`, `FEEDBACK_MODEL`, `ASSESSMENT_MODEL` or the agent's `LIVE_MODEL` at another model; restart the processes |

## Numbers to watch each week of the soft launch

| Area          | What to track                                                                               |
| ------------- | ------------------------------------------------------------------------------------------- |
| Activation    | Share of new sign-ups who finish onboarding, then their first conversation, on day 0        |
| Retention     | Day 1, day 7 and day 30 return rates; streaks                                               |
| Learning      | Placement tests taken; check-in score changes; review cards done                            |
| Money         | Free to trial; trial to paid; refunds; churn after the first renewal                        |
| Quality       | Call failure rate; coach response latency; feedback ready within 2 minutes; eval pass rates |
| Notifications | Opt-in rate; open rate per template; opt-outs after a push                                  |

Change one thing at a time, and keep a short weekly note of what moved and why.
