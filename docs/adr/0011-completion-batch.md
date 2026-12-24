# 0011: Google sign-in, parental consent, on-device reminders, crash reports

Status: accepted

## Context

Before launch, the founder chose Google sign-in as the one social sign-in, and asked for the remaining development gaps to be closed: consent for children (ADR 0008 left it open), reminders that work offline, crash reporting, a voice load test, and layouts for every phone size.

## Decision

**Google sign-in, with email codes as the backup.** The app gets a Google ID token (audience: the web OAuth client id); `POST /v1/auth/google` checks it against Google's published keys (`jose`, issuer and audience from `GOOGLE_CLIENT_IDS`). The account is found by the Google subject, else by email, but only if Google says the email is verified: otherwise someone could make a Google account with another person's address and take over their Voxa account. A new account takes the first name from Google. Disabled, pending-deletion and parent-deleted accounts follow the same rules as email sign-in. With `GOOGLE_CLIENT_IDS` empty, the endpoint answers 503 and the app hides the button.

**Parental consent by email for under-13s.** A child can browse, but starting a conversation, text chat or assessment returns `PARENTAL_CONSENT_REQUIRED` until a parent says yes. The child types a parent's email (`POST /v1/me/parental-consent`). The parent gets a link to a plain web page on the API (`/parent/consent/:token`, no scripts, `no-store`). The page says what we keep and what we never do, and offers yes or no. Later, the same link lets the parent withdraw or delete the account (deletion needs a tick box). Only the token's hash is stored. A resend replaces the link. Three sends an hour. The child's own email is refused. After a parent's no, the child can't ask again from the app. A deletion by a parent is backdated past the grace period, so the next purge run removes the account, and signing in can't bring it back. `/v1/me` carries `parentalConsent` with the parent's email masked. The consent row is in the data export (without the token).

**Reminders scheduled on the phone.** The app books the next 7 daily reminders with Notifee at the learner's time (19:00 when none is chosen). A time inside quiet hours moves to the end of quiet hours, today's reminder is skipped once the learner has practised, and nothing is booked when reminders are off. It rebooks when Home loads or the settings change, and clears on sign-out. Devices that do this register with `localReminders: true`. The server then skips its daily-reminder and reviews-due pushes for that learner while such a device was seen in the last 14 days. Streak, lapsed and account messages still come from the server.

**Crash reports with Crashlytics.** Collection is on in release builds only and only when Firebase is configured. Reports carry the error and the route names visited: no account id, email, name or conversation text. A root error boundary shows "Something went wrong" with "Try again" instead of a blank app.

**Voice load test.** `apps/agent/loadtest/voice.ts` (`@livekit/rtc-node`) plays a recorded WAV as each simulated learner and times each reply: from the learner going quiet (600 ms of silence) to the coach's first sound. It fails on more than 2% failed calls or p95 over 1.5 s. It refuses `voxa.app` hosts.

**Every phone size.** `useLayout()` scales hero sizes from a 390×844 design, within 0.8–1.2 and at most 24% of the screen height. Short screens (under 640 pt) and large text (font scale 1.3 or more) always scroll. Content sits in a centred column of at most 560 pt. Phones are portrait. Tablets and foldables rotate (Android 16 ignores orientation locks on large screens).

## Consequences

- Email consent is the "email plus" level. It may not count as verifiable consent in every country (COPPA's stricter methods are a card check or ID). Legal advice per launch country is still needed. The age band is still self-declared.
- Existing under-13 accounts are blocked from talking until a parent says yes.
- Two places can send a daily reminder. The server skips its own for phones that book them, and phones that never registered for push still get the server's.
- Native setup still to do once credentials arrive: Google OAuth client ids, `google-services.json` and `GoogleService-Info.plist` (push and Crashlytics), the iOS URL scheme for Google sign-in, and the Crashlytics upload of mapping files in release builds.
