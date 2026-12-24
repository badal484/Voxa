# Privacy labels (App Store) and Data safety (Google Play)

What Voxa collects, as the code stands. Re-check this before every release that touches data: a wrong label can get the app pulled. Have the privacy policy say the same thing.

## What the app collects and why

| Data                                                                                            | Where it comes from                        | Kept                                                                                 | Used for                                                                 |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Email address                                                                                   | Sign-in                                    | Until account deletion                                                               | Account, sign-in codes, account emails                                   |
| Display name (optional)                                                                         | Onboarding                                 | Until deletion                                                                       | The coach uses it in conversation                                        |
| Age band, first language, goal, job title (optional), daily minutes, coach and correction style | Onboarding and profile                     | Until deletion                                                                       | Personalising lessons; teen mode                                         |
| Voice audio                                                                                     | Microphone during a call                   | **Not stored by Voxa.** Streamed live to speech-to-text and through the media server | Understanding what the learner says                                      |
| Conversation transcripts and text-chat messages                                                 | Calls and text chat                        | Until deletion                                                                       | Feedback, review cards, progress, the learner's history                  |
| Corrections, skill progress, review cards, scores, CEFR level                                   | Created by Voxa                            | Until deletion                                                                       | Teaching and progress                                                    |
| Coach memories ("Has an interview on Friday")                                                   | Created from conversations                 | Until the learner erases them or deletes the account                                 | Personal follow-ups; shown and erasable in the app                       |
| Purchase history and subscription status                                                        | App Store / Google Play through RevenueCat | Until deletion (raw store events kept as purchase records)                           | Access to paid plans                                                     |
| Cancel reason (optional), with the plan and store                                               | Manage subscription in the app             | Until account deletion                                                               | Learning why people leave, to fix it                                     |
| Support requests: messages, topic, app and OS version, the conversation reported                | Help and support in the app                | Until account deletion                                                               | Answering the learner's request                                          |
| Push token, time zone, locale, app version, device name                                         | The device                                 | Until sign-out or deletion                                                           | Reminders at local times; account security (which devices are signed in) |
| Google account id, and the first name from Google (only for a new account)                      | Continue with Google                       | Until account deletion                                                               | Sign-in                                                                  |
| A parent's email, and their yes or no (children under 13)                                       | The child, then the parent's page          | Until account deletion                                                               | Parental consent                                                         |
| Crash reports: the error, app version, device model, OS, the last screens opened                | Firebase Crashlytics, release builds       | 90 days (Crashlytics)                                                                | Fixing crashes. No name, email, account id or anything said              |
| IP address                                                                                      | Every request                              | Short-lived in rate limits and server logs                                           | Security and abuse limits                                                |

Not collected: location, contacts, photos, health data, advertising identifiers or analytics SDKs. Nothing is used for tracking or advertising, and nothing is sold.

**Service providers** process data for Voxa and are not "sharing" under either store's rules:

- Anthropic (Claude) for coaching, feedback and scoring
- Deepgram for speech-to-text
- Cartesia for text-to-speech
- LiveKit for the media server
- RevenueCat for purchases
- Firebase Cloud Messaging for push, and Firebase Crashlytics for crash reports
- Google for sign-in
- Resend for email
- the hosting provider

Before launch:

- Check each provider's data-retention settings. Turn off training on customer data and keep retention as short as each allows, especially for audio.
- List the providers in the privacy policy.

## App Store privacy label

**Data used to track you:** none.

**Data linked to you** (all for _App Functionality_; also _Product Personalization_ where noted):

| Apple category | Data type           | Notes                                                                                                                                                    |
| -------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contact Info   | Email Address       | Sign-in                                                                                                                                                  |
| Contact Info   | Name                | Optional display name                                                                                                                                    |
| User Content   | Audio Data          | Streamed for transcription, not stored. Apple counts data sent off the device as collected unless it's handled only in real time; declare it to be safe. |
| User Content   | Other User Content  | Transcripts, text-chat and support messages, coach memories. Also Product Personalization.                                                               |
| Purchases      | Purchase History    | Subscription status                                                                                                                                      |
| Identifiers    | User ID             | Account id                                                                                                                                               |
| Usage Data     | Product Interaction | Practice history, streaks and progress. Also Product Personalization.                                                                                    |
| Other Data     | Other Data Types    | Age band, first language, goal, job title                                                                                                                |
| Diagnostics    | Crash Data          | Crashlytics. App Functionality, not linked to the user's identity (no account id is attached)                                                            |

**Data not linked to you:** none declared. IP addresses are used only for security limits and short-lived logs, which Apple's guidance treats as not needing a label when not used for other purposes. Confirm against the current guidance.

## Google Play Data safety

- **Data shared with third parties:** No (service providers are excluded).
- **Data collected:** Yes.
- **Encrypted in transit:** Yes (HTTPS and secure WebRTC).
- **Users can request deletion:** Yes, in the app (Profile → Delete account), with a 30-day grace period; a daily job then deletes the account and everything linked to it, including the RevenueCat record. Add the web deletion link Play requires.
- **Users can get a copy of their data:** Yes, in the app (Profile → Email me a copy of my data), sent as a JSON file to the account's email. Internal team notes and audit records come with a formal request to support.

| Play category            | Data type                                            | Collected | Ephemeral                       | Required                | Purpose                               |
| ------------------------ | ---------------------------------------------------- | --------- | ------------------------------- | ----------------------- | ------------------------------------- |
| Personal info            | Email address                                        | Yes       | No                              | Required                | Account management, App functionality |
| Personal info            | Name                                                 | Yes       | No                              | Optional                | App functionality, Personalization    |
| Personal info            | Other info (age band, first language, goal, job)     | Yes       | No                              | Required (job optional) | Personalization                       |
| Audio                    | Voice or sound recordings                            | Yes       | **Yes**, processed in real time | Required for calls      | App functionality                     |
| Messages                 | Other in-app messages (text chat, support)           | Yes       | No                              | Optional                | App functionality                     |
| App activity             | Other user-generated content (transcripts, memories) | Yes       | No                              | Required                | App functionality, Personalization    |
| App activity             | Other actions (practice history, streaks)            | Yes       | No                              | Required                | App functionality, Personalization    |
| Financial info           | Purchase history                                     | Yes       | No                              | Optional                | App functionality                     |
| Device or other IDs      | Push token                                           | Yes       | No                              | Optional                | App functionality (reminders)         |
| App info and performance | Crash logs, Diagnostics                              | Yes       | No                              | Required                | Analytics (fixing crashes)            |
| Personal info            | Email address (a parent's, for under-13s)            | Yes       | No                              | Optional                | App functionality (parental consent)  |

## Open questions before launch

- **Decision: Voxa is open to every age.** Nobody is turned away by age ([ADR 0008](../adr/0008-open-to-every-age.md)). Instead:
  - **Under 18 (teen mode):** no offers, discounts or marketing pushes; age-appropriate topics.
  - **Under 13 (child mode):** on top of teen mode, a child-friendly coach that never asks for or repeats personal details, and no coach memories are saved.
- **Parental consent (built).** Under 13, the coach is off until a parent says yes from an emailed link ([ADR 0011](../adr/0011-completion-batch.md)). The parent can withdraw or delete the account from the same page.
- **Remaining legal risk.** An emailed yes is the "email plus" method; it may not count as _verifiable_ parental consent everywhere the law asks for it before collecting a child's data (including voice):
  - US (COPPA): under 13.
  - EU and UK: under 13–16, depending on the country.
  - India (DPDP Act, as its rules come into force): under 18.

  Get legal advice for each launch country on whether email consent is enough there. Don't list the app in a "Kids" or "Families" store category. In the store questionnaires, answer that under-13s may use the app.

- **Privacy policy:** describe teen and child mode, and give parents a way to ask for their child's data to be deleted (the in-app delete already works).
