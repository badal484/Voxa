# Store listing (English)

Every claim here matches what the app does today. Don't add numbers we can't prove (users, ratings, "fastest", "#1") and don't use other brands' or exam names as keywords. Lengths were checked against each store's limit.

## App Store

| Field            | Text                                                                                                                                                                                                                                                                                                                                                                                                                           | Length    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| Name             | Voxa: Speak English                                                                                                                                                                                                                                                                                                                                                                                                            | 19 / 30   |
| Subtitle         | Real conversations, AI coach                                                                                                                                                                                                                                                                                                                                                                                                   | 28 / 30   |
| Keywords         | english,speaking,practice,conversation,tutor,fluency,interview,grammar,vocabulary,talk,coach,learn                                                                                                                                                                                                                                                                                                                             | 98 / 100  |
| Promotional text | Talk out loud with your AI English coach about your job, travel or daily life. After each chat you get three fixes, explained in your own language.                                                                                                                                                                                                                                                                            | 147 / 170 |
| Category         | Education (secondary: Reference)                                                                                                                                                                                                                                                                                                                                                                                               |           |
| Age rating       | Answer the questionnaire honestly: open-ended AI conversation usually rates higher than 4+. There's no contact between users. Every age can use Voxa: teen mode applies to 13–17 and child mode to under-13s (see PRIVACY_LABELS.md). Under-13s need a parent's yes by email before their first conversation. Don't join the Kids (Apple) or Families (Google Play) programmes without legal advice: they add their own rules. |           |

## Google Play

| Field             | Text                                                                           | Length  |
| ----------------- | ------------------------------------------------------------------------------ | ------- |
| Title             | Voxa: Speak English with AI                                                    | 27 / 30 |
| Short description | Practise speaking English out loud with an AI coach. 3 fixes after every talk. | 78 / 80 |
| Category          | Education                                                                      |         |
| Tags              | Language learning, Education                                                   |         |

## Full description (both stores)

The App Store allows 4,000 characters; this is about 1,900.

> **Speak English with confidence, out loud, every day.**
>
> Voxa is an AI speaking coach. You don't tap answers or match words: you talk, your coach listens and answers like a real person, and the conversation goes where you take it.
>
> **Practise the conversations that matter to you**
> Job interviews, meetings with your team, coffee with a colleague, checking in at a hotel, ordering at a café, making weekend plans, disagreeing politely, negotiating an offer and more. Your coach plays the other person and adapts to your level as you speak.
>
> **Feedback that helps, not a list of everything you got wrong**
> After each conversation you get the three fixes that will help you most, each with a short explanation, in your first language too (20 languages, including Hindi, Spanish, Portuguese and Arabic). Your coach doesn't interrupt you while you talk, but uses the right form naturally in the reply, like a good teacher.
>
> **Know your level and watch it move**
> A short spoken placement test gives you your CEFR level (A1 to C2) and a Voxa score. A short spoken check-in every 14 days shows how far you've come.
>
> **Choose your coach**
> Maya is warm and patient, Arjun upbeat and direct, Grace calm and thoughtful. Switch at any time.
>
> **Your own notebook**
> Each fix becomes a review card. Voxa brings it back just before you'd forget it, so the right form sticks.
>
> **A plan for today**
> Each day Voxa picks one conversation for you and tells you why, based on your goal and the mistakes you actually make.
>
> **When you can't speak**
> In a quiet office or with a sore throat? Type to the same coach instead and still get your feedback.
>
> **You stay in control**
> See what your coach remembers about you and erase any of it. Reminders come at your usual time, never at night, and you choose which ones you get. Delete your account in the app at any time.
>
> **Plans**
> Free: 5 minutes of conversation every day. Pro: 30 minutes a day. Premium: 60 minutes a day. Level tests and notebook reviews are always free.
>
> Payment is charged to your App Store / Google Play account. Subscriptions renew automatically unless cancelled at least 24 hours before the end of the current period. Manage or cancel any time in your account settings.
>
> Terms: https://voxa.app/terms · Privacy: https://voxa.app/privacy

The pages are in `apps/web` (see its README). Host them at voxa.app so these URLs work before you submit: Apple requires working links to the terms and privacy policy for subscriptions. Google Play's data safety form also asks for an account deletion URL: https://voxa.app/delete-account.

## Screenshots

The images are ready in `apps/web/store-assets/`, rendered from `apps/web/store/screens.html` with `pnpm --filter @voxa/web store-assets`:

| Store                       | Folder                     | Size        |
| --------------------------- | -------------------------- | ----------- |
| Google Play phone           | `google-play/phone/`       | 1080 × 1920 |
| Google Play feature graphic | `google-play/`             | 1024 × 500  |
| Google Play icon            | `google-play/icon-512.png` | 512 × 512   |
| App Store iPhone 6.9″       | `app-store/iphone-6.9/`    | 1320 × 2868 |
| App Store iPhone 6.5″       | `app-store/iphone-6.5/`    | 1242 × 2688 |

Six shots, in this order, matching the description:

1. talk out loud (a conversation in progress)
2. three fixes, explained in Hindi, Portuguese and Spanish
3. the situations you can practise
4. your level and Voxa score
5. today's plan and reviews due
6. choose your coach

The phone screens are drawn to match the app's screens, with example content. Before you submit, put each one next to the same screen on a real phone and fix anything that differs: the stores reject screenshots that don't show the app as it is. If the app supports iPad, add 13″ shots (2064 × 2752).

Don't add claims the app can't back: no "40+ languages" (it's 20), free trial, team plans, recordings of your voice, or a promised level by a date.

## App review notes (Apple)

> Voxa is a speaking app: the main feature needs the microphone and a network connection. Sign in with the email below; the code is fixed for the review account. Tap "Start" on Today to begin a conversation. If you can't speak during review, tap "Can't talk right now? Type instead" for the same coach in text. Subscriptions use StoreKit through RevenueCat; use a sandbox account to test purchases.

Before submitting, set up the review account:

1. Choose an email on your domain (it needn't be a real mailbox) and a random 6-digit code, then set `REVIEW_ACCOUNT_EMAIL` and `REVIEW_ACCOUNT_CODE` on the API. That email gets the fixed code and no email is sent. Rate limits and the 5-wrong-tries limit still apply.
2. Sign in once yourself and finish onboarding, so reviewers land on Today.
3. In the admin panel, give the account Pro with a grant, so reviewers can try everything without paying.
4. Put the email and code in the review notes for Apple (App Review Information) and Google (App access).
5. Remove both settings after approval. Anyone who learns the code can sign in to that one account, which has no access beyond a learner's.
