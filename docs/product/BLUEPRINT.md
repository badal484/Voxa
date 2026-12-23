# Global AI English Tutor: Full Blueprint

*Product, business model, architecture, UI/animation, edge cases, and a build plan for Claude Code.*
*Stack: React Native **CLI** (bare, New Architecture, no Expo) + Node.js/Express + LiveKit (WebRTC) for voice. Version 2, December 2026.*

> **What changed in v2:** Expo removed and replaced with React Native CLI libraries and a native release pipeline (Sections 5.2 and 12). Voice transport upgraded from raw WebSocket to WebRTC with LiveKit and Node.js voice agents (Section 5.2b). A full gap review added more advanced features, AI quality testing, growth tooling, legal items and about 30 more edge cases (Sections 12–14).

> **Companion files:** `LEARNING_ENGINE.md` explains how the app finds each learner's level, plans and teaches, adapts in real time, supports every native language, and makes learners feel valued. `ADMIN_NOTIFICATIONS_OFFERS.md` explains the admin panel, the notification system (automatic and manual) and the offer system.

> **How to use this file:** It lives in `docs/product/`. When you build with Claude Code, tell it: *"Read BLUEPRINT.md and implement Phase N, step X."* Work one step at a time. Each phase in Section 10 is written as a set of tasks Claude Code can do.

---

## 0. The short version (read this if nothing else)

1. **Don't build "another Speak".** Speak (reported $100M+ annual revenue in late 2025, $1B valuation, 10–15M downloads) has won the "general speaking practice" category. You win with a **sharper promise**: *"Speak confidently at work and in interviews, in 90 days, measured."* Adult professionals and job-seekers worldwide pay the most, churn the least, and employers will reimburse them.
2. **The moat is not the AI.** Everyone calls the same models. Your moat is: (a) **measured progress** the user can see and show others (a speaking score, like a credit score for English), (b) **memory**: a tutor that remembers your job, your mistakes and your goals, (c) **feeling safe**: no judgment, instant replies, beautiful feedback, and (d) **B2B/certification** later.
3. **Unit economics will kill you if you aren't careful.** Fully speech-to-speech realtime models are the best experience, but at about $32 per 1M audio input tokens and $64 per 1M output tokens, a heavy user (20 min/day) can cost **more than they pay**. The architecture below uses a **cascaded voice pipeline by default** (streaming STT → LLM → streaming TTS, about $0.01–0.03/min) and keeps realtime models for premium moments.
4. **Price by region (PPP).** $14.99/mo in the US is a lot of money in Brazil or Vietnam. Use 3–4 price tiers by country. Annual plans first, with a 7-day trial.
5. **Build order:** a voice conversation that feels instant → feedback that feels magic → progress score → paywall → retention loops → B2B.

---

## 1. Market research: who is already doing this and what we learn

> Figures come from press reports and third-party trackers. They change often; check app-store listings before quoting them.

| Company | What it does well | Weakness / gap we can use | Price (approx.) |
|---|---|---|---|
| **Speak** (OpenAI-backed; $78M Series C at $1B, Dec 2024; reported $100M+ revenue late 2025) | Speaking-first lessons, repeat-after-me drills, AI role-play, very polished. Started in Korea and grew market by market. Moving into enterprise. | Lesson tracks are generic; little career focus; progress is shown as "lessons done" rather than real ability; mobile-only. | ~$14–20/mo, ~$84–99/yr, varies by region |
| **Praktika** | AI avatar tutors (face on screen), cheap, aggressive performance marketing. | Avatars feel uncanny; shallow memory; reviews complain about repetitive content. | ~$8–10/mo |
| **ELSA Speak** | Best-known pronunciation scoring at phoneme level; strong in Vietnam and Asia. | Drill-heavy and boring; weak at open conversation. | ~$10–12/mo, lifetime deals |
| **Duolingo (Max, Video Call with Lily)** | Huge habit and gamification engine, brand, free tier. | English for real work is not its strength; feels like a game, not a coach; adults "graduate" out of it. | Max ~$14+/mo |
| **Loora, Langua, Talkface, TalkPal, etc.** | Conversation practice with AI. | Mostly thin wrappers around an LLM; little pedagogy; little measurement. | ~$10–30/mo |
| **Cambly, Preply (human tutors)** | Real humans, real accountability. | $10–40 per *hour*; scheduling friction; shyness. | Expensive |

### Lessons from them

- **Speaking-first wins.** People already know grammar from school; what they lack is the **confidence to speak**. Speak built its brand on "speak out loud from minute one".
- **Go market by market.** Speak got to product-market fit in **one country (Korea)** before expanding. Pick 2–3 launch markets with high willingness to pay, not "the world" on day 1.
- **Performance marketing is costly.** Praktika and others buy installs with ads. Your growth must come partly from **shareable results** (score cards, certificates, LinkedIn badge) and B2B.
- **Pronunciation scoring alone is not enough** (ELSA's ceiling). **Conversation alone is not enough** (wrapper apps churn). Combine both with a **curriculum and a measurable score**.

---

## 2. "If I were the founder of Speak": mistakes I'd avoid

1. **Starting too broad.** "Learn English" is a feature, not a product. Start with **one painful outcome**: job interviews, meetings, presentations, customer calls. Add travel and daily life later.
2. **Measuring lessons, not ability.** Users quit when they can't *feel* progress. Ship a **Speaking Score (0–100, mapped to CEFR A1–C2)** from week 1, re-tested every 2 weeks.
3. **Latency.** A tutor that takes 3 seconds to answer feels like a robot. Target **< 800 ms from the end of the user's speech to the first audio back**. This one number decides whether the product feels magical.
4. **Over-correcting.** Correcting every mistake mid-sentence kills confidence. Correct gently, **after** the turn, and only the 1–3 errors that matter most.
5. **Ignoring AI cost until scale.** Design cost controls from day 1 (Section 5.6).
6. **Content that doesn't adapt.** Static lessons get boring. Generate scenarios from the user's **real life** ("I'm a nurse in Manila applying to the UK NHS").
7. **One price worldwide.** Loses most of the world. Use PPP pricing.
8. **Waiting too long for B2B.** Companies (BPOs, IT services, hospitals, hotels, airlines) pay $5–15 per seat per month for staff English. That revenue is steadier than consumer revenue.
9. **Building custom ML too early.** Use APIs first, measure, then replace the most expensive piece with your own or open-source models once you have volume.

---

## 3. The product

### 3.1 Positioning

**Name idea:** pick something short and global (check trademark and domain), not English-only wordplay.
**Tagline:** *"Your personal English coach for work. Speak with confidence in 90 days, and see your score rise."*

**Primary user (ICP):** adults aged 20–45, non-native English speakers, who need English for **career**: job interviews, meetings, emails turned into calls, promotions, moving abroad. Intermediate level (A2–B2): they can read but freeze when speaking.

**Launch markets (suggested):** pick 3 with high willingness to pay and a strong career-English need, for example **Brazil, Mexico/LatAm (Spanish), Japan or Korea, Vietnam, Turkey, Saudi Arabia/UAE, Poland, Germany**. India is a large volume market at a lower price tier. Localise the **app UI and explanations into the user's native language** (feedback explained in Portuguese converts much better than in English for A2 learners).

### 3.2 The core loop (what a user does daily, about 10–15 minutes)

```
Open app → "Today's session" (personalised, 10 min)
   ├─ 1. Warm-up: 3 phrases, repeat & get pronunciation score (2 min)
   ├─ 2. Main: role-play conversation tied to the user's goal (5–7 min)
   │       e.g. "Your manager asks why the project is late"
   ├─ 3. Feedback: top 3 fixes, "say it better" rewrite, re-try (2 min)
   └─ 4. Streak + XP + score delta → share card (optional)
```

### 3.3 Feature list (MVP → V1 → V2)

**MVP (launch, roughly 3–4 months):**
- Onboarding: native language, goal (interview / work / travel / exam / daily), job, level test (2-minute spoken placement test) → initial Speaking Score.
- **Free Talk** with the AI tutor (voice, push-to-talk and hands-free modes).
- **Role-play scenarios** (50 hand-written ones to start, then AI-generated ones personalised to the user's job).
- **Pronunciation drills** with word and phoneme highlighting (red/yellow/green).
- **Post-conversation report:** grammar fixes, better vocabulary, fluency (words per minute, filler words like "umm"), pronunciation, and a "say it like a native" rewrite.
- **Speaking Score** (0–100 + CEFR band) and history graph.
- **Streaks, daily goal, push reminders.**
- Subscription paywall (Apple/Google in-app purchase via RevenueCat), 7-day free trial.
- Native-language explanations (start with 5–8 UI languages).

**V1 (months 4–8):**
- **Tutor memory:** remembers user facts ("your interview at Siemens is on Friday") and recurring mistakes, and builds sessions around them.
- **Mistake notebook + spaced repetition (SRS)** of the user's *own* errors.
- **Interview Simulator:** paste a job description → mock interview → scored report.
- **Meeting / presentation rehearsal:** user pastes their talk → practise it → feedback on clarity and pace.
- **Accent & tone options:** US, UK, Australian, Indian English voices; formal vs casual.
- **Shareable certificate / LinkedIn badge** for score milestones (growth loop).
- Web app (React Native Web or Next.js) for desktop practice.

**V2 (months 8–18):**
- **B2B dashboard** for companies: seats, team progress, SSO, reports. This is a high-margin business.
- **Exam prep packs** (IELTS / TOEFL / PTE / Duolingo English Test speaking sections) as paid add-ons, a big market in South Asia, China, the Middle East and Africa.
- **Live "real-life" mode:** practise in the background before a real call; "phrase of the moment" overlay.
- **Human tutor marketplace upsell** (optional): AI for daily practice plus a monthly 25-minute human check-in at a premium tier.
- **Kids/teens** only later and with separate compliance (COPPA/GDPR-K). Avoid it at the start.

### 3.4 What makes us *better* (differentiators)

1. **Career outcome focus** with scenario libraries per profession (IT, nursing, sales, hospitality, finance, engineering, customer support).
2. **Speaking Score**: measurable, re-testable, shareable.
3. **Memory and personalisation**: feels like *your* coach.
4. **Gentle, layered feedback**: a "confidence first" pedagogy.
5. **Low latency and beautiful voice UI.**
6. **Native-language support** throughout for beginners, fading as the user improves.
7. **Fair global pricing.**

---

## 4. Business model

### 4.1 Revenue streams

| Stream | When | Notes |
|---|---|---|
| **Consumer subscription** (freemium + trial) | Day 1 | Main revenue at the start. |
| **Premium tier** (more minutes, interview sim, realtime voice, exam packs) | V1 | Captures power users and covers their AI cost. |
| **B2B seats** | V2 (start pilots in V1) | $5–15 per seat per month, annual contracts, low churn. |
| **Exam packs / one-time purchases** | V2 | IELTS/TOEFL speaking prep. |
| **Certificates** (paid verified score) | V2 | Proctored speaking test, $10–30. |

**No ads.** Ads cheapen a learning product and pay very little in your markets.

### 4.2 Pricing (example: test everything)

| Tier | US/UK/EU/AU/JP/KR (Tier A) | Gulf, Eastern Europe, LatAm high (Tier B) | Brazil, Mexico, Turkey, SE Asia (Tier C) | India, Pakistan, Egypt, Nigeria, Vietnam (Tier D) |
|---|---|---|---|---|
| **Free** | 1 lesson/day, 5 min free talk/day, basic feedback | same | same | same |
| **Pro monthly** | $14.99 | $9.99 | $6.99 | $3.99 |
| **Pro annual** | $89.99 (show as $7.50/mo) | $59.99 | $39.99 | $24.99 |
| **Premium annual** (unlimited fair-use, realtime voice, interview sim, exam packs) | $149.99 | $99.99 | $69.99 | $39.99 |

- Set local prices in App Store Connect and Google Play per country; RevenueCat handles offerings and A/B tests.
- **Push annual plans**; most revenue in this category comes from annual plans bought during the trial.
- Use **web checkout (Stripe)** where store rules allow it to avoid the 15–30% store fee. Rules for linking out differ by country and change often; check current Apple and Google policy.
- **Fair-use limits** even on "unlimited" (for example 60 min of AI talk per day) to protect margins.

### 4.3 Unit economics (estimates; re-check with live API prices)

**AI cost per minute of conversation:**

| Pipeline | Approx. cost/min | Experience |
|---|---|---|
| Cascaded: streaming STT + fast LLM + streaming TTS | **~$0.01–0.03** | Very good if built carefully (latency ~700–1200 ms) |
| Speech-to-speech realtime model (e.g. gpt-realtime family, ~$32/1M audio in, ~$64/1M out) | **~$0.10–0.30+** (grows as context gets longer) | Best: interruptions, emotion, ~300–600 ms |
| Pronunciation assessment (e.g. Azure; billed like speech-to-text, ~$1/audio hour baseline) | **~$0.02/min of scored audio** | Only run on drills and selected turns |

**Example monthly cost for a Pro user** (average 12 min/day × 20 active days = 240 min):
- Cascaded: 240 × $0.02 ≈ **$4.80**, plus feedback LLM calls ≈ $0.50 → **~$5.30**.
- With a Tier C annual plan ($39.99/yr ≈ $3.33/mo), that user **loses money**.

**What we do about it:**
1. **Heavy users are a minority.** Most paid users average far less than the active ones. Model on the median, guard the tail with fair-use limits.
2. **Route by tier and region:** cheaper models (small LLM, cheaper TTS, open-source Whisper/Parakeet on your own GPUs at scale) for Tier C/D; premium realtime voice only on Premium.
3. **Trim context:** a rolling summary instead of the full transcript; prompt caching for the system prompt.
4. **Cache TTS** for all fixed lesson content (pre-generate it once and store it in a CDN; cost near zero after that).
5. **At scale, self-host** STT (Whisper-large-v3-turbo / Parakeet) and TTS (open models) on GPUs, which can cut cost 3–10× at volume.

**Target metrics:** gross margin > 70%; LTV/CAC > 3; trial→paid > 10% (good) / 20% (great); month-12 annual renewal > 35%; D1 retention > 40%, D30 > 15%.

### 4.4 Go-to-market

1. **Content-led organic growth:** short videos (TikTok, Reels, YouTube Shorts) in each launch market's language. "Common English mistakes Brazilians make in interviews" is the format that works. Turn real (anonymised, consented) AI feedback moments into content.
2. **Share loops:** Speaking Score cards, LinkedIn certificates, "I just passed my mock interview" cards.
3. **App Store Optimisation** in every local language.
4. **Referral:** give 1 month, get 1 month.
5. **Paid ads** only after organic trial→paid conversion is proven; start in Tier A/B.
6. **B2B pilots:** BPO and call-centre companies in the Philippines, India, LatAm and Eastern Europe; IT outsourcing firms; hospitals recruiting foreign nurses.
7. **Partnerships:** universities, job platforms, immigration consultants.

---

## 5. Architecture

### 5.1 High-level diagram

```
┌──────────────────────── React Native app (CLI, New Arch) ───────────────────────┐
│ UI (Reanimated, Skia, Rive) • Audio capture (16 kHz PCM) • VAD • Audio playback │
│ Local DB (MMKV/SQLite) • Offline queue • RevenueCat SDK • Analytics • Sentry    │
└───────────────┬────────────────────────────────┬────────────────────────────────┘
                │ HTTPS (REST/JSON)              │ WebRTC audio via LiveKit (UDP, AEC, jitter buffer)
                │                                │ + data channel for JSON events
                ▼                                ▼
┌──────────── API service (Node/Express) ───┐  ┌─ Voice agents (Node, LiveKit Agents)┐
│ Auth • Users • Lessons • Progress • Score │  │ Session orchestration per call     │
│ Billing webhooks • Content • Feature flags│  │ STT stream ↔ LLM stream ↔ TTS stream│
└───────┬─────────────────┬─────────────────┘  │ Barge-in, turn detection, timeouts │
        │                 │                    └───────┬──────────────┬─────────────┘
        ▼                 ▼                            ▼              ▼
   PostgreSQL        Redis (cache,             AI providers     Job queue (BullMQ on Redis)
   (primary data)    rate limits, sessions,    (STT, LLM, TTS,   ├─ Post-session feedback
                     pub/sub)                  pronunciation)    ├─ Score computation
        │                                                        ├─ Memory extraction
        ▼                                                        ├─ Push notifications
   Object storage (S3/R2) + CDN: audio clips, TTS cache, assets  └─ Analytics export
```

**Why separate Node services?** Long-lived voice sessions have very different scaling needs (CPU/network-bound, one agent process per live call) from short REST calls. Keep them in **one monorepo**, deploy them as separate services. The API issues a short-lived **LiveKit room token** (`POST /v1/voice/sessions`) after checking entitlement and minute budget; the app joins the room; a Node voice agent joins the same room and runs the STT → LLM → TTS pipeline.

### 5.2 Tech stack

**Mobile (React Native CLI, no Expo):**
- **React Native CLI** project (`npx @react-native-community/cli init`), latest stable RN (0.8x line; the New Architecture is the only architecture since 0.82, and Hermes V1 is the default engine since 0.84). Pin the version and upgrade with the **React Native Upgrade Helper** once per quarter.
- **TypeScript** (strict mode) everywhere.
- Navigation: **React Navigation 7** (`@react-navigation/native-stack`, bottom tabs, deep linking config).
- State: **Zustand** (client state) + **TanStack Query** (server state, caching, retries, offline persistence).
- Storage: **react-native-mmkv** (fast key-value), **@op-engineering/op-sqlite** (offline lessons, mistake notebook, SRS queue), **react-native-keychain** (refresh tokens in Keychain/Keystore, never in plain storage).
- Voice transport: **@livekit/react-native** + **@livekit/react-native-webrtc** (WebRTC with hardware echo cancellation, noise suppression, auto gain).
- Audio for drills and playback: **react-native-audio-api** (Software Mansion; Web Audio API on native) for recording clips, waveforms and low-latency playback of cached TTS. Write one small **Turbo Module** of your own (Swift `AVAudioSession` + Kotlin `AudioManager`) to control audio session category, Bluetooth routing and audio focus exactly. This is the big advantage of CLI: full native control.
- On-device VAD: **Silero VAD** via **onnxruntime-react-native**, energy-based fallback. Optional on-device STT for offline drills: **whisper.rn** (whisper.cpp).
- Animation: **react-native-reanimated 4**, **react-native-gesture-handler**, **@shopify/react-native-skia**, **rive-react-native**, **lottie-react-native**, **react-native-haptic-feedback**.
- Lists and images: **@shopify/flash-list**, **@d11/react-native-fast-image** (maintained FastImage fork), **react-native-svg** + **lucide-react-native** icons.
- Purchases: **react-native-purchases** + **react-native-purchases-ui** (RevenueCat paywalls you can change remotely).
- Auth: **@react-native-google-signin/google-signin**, **@invertase/react-native-apple-authentication** (Apple requires Sign in with Apple if you offer Google sign-in).
- Push: **@react-native-firebase/messaging** (FCM/APNs) + **@notifee/react-native** (local and rich notifications, channels, scheduled reminders).
- Device and system: **react-native-permissions**, **@react-native-community/netinfo**, **react-native-device-info**, **react-native-localize**, **react-native-config** (dev/staging/prod environments), **react-native-bootsplash** (native splash), **react-native-safe-area-context**, **react-native-screens**, **react-native-edge-to-edge** behaviour for Android 15+.
- i18n: **i18next + react-i18next** + **react-native-localize**; RTL via `I18nManager`.
- Monitoring: **@sentry/react-native** (crashes, ANRs, performance, source maps), **posthog-react-native** (analytics, feature flags, experiments, session replay with masking).
- Attribution: **react-native-appsflyer** or **react-native-adjust** (needed the day you start paid ads; supports SKAdNetwork/AdAttributionKit on iOS).
- OTA JS updates (CodePush on App Center was retired in 2025): use a maintained CodePush-compatible service (**Bitrise CodePush**, **Revopush**) or self-host (**react-native-ota-hot-update** on your own S3/CDN). Only ship JS/asset fixes over the air; native changes go through the stores.
- Builds and release: **Fastlane** (match for iOS signing, `gradle` lanes for Android, upload to TestFlight and Play internal testing) run in **GitHub Actions** (macOS runner for iOS) or **Codemagic/Bitrise**. Three build flavours: `dev`, `staging`, `prod` (separate bundle IDs and API URLs).
- Testing: **Jest** + **React Native Testing Library** (unit/components), **Maestro** (E2E flows on real devices/emulators), **Reassure** (performance regression tests), **Flashlight** (Android performance score).

**Backend (Node.js + Express):**
- Node 22 LTS, **TypeScript**, **Express 5**.
- Validation: **zod** (shared schemas between app and server through a `packages/shared` folder).
- DB: **PostgreSQL** (Neon, Supabase, RDS or Cloud SQL) with **Drizzle ORM** or Prisma; **pgvector** for memory embeddings.
- Cache/queue: **Redis** + **BullMQ**.
- Voice: **LiveKit** server (open source, self-host on your own servers, or LiveKit Cloud to start) + **@livekit/agents** (Node.js Agents SDK, includes the semantic turn detector) for the voice agent; **livekit-server-sdk** in the API to create rooms and tokens. Keep a plain **ws** WebSocket fallback for networks that block WebRTC (LiveKit also falls back to TURN over TCP/TLS 443).
- Auth: own JWT (access 15 min + rotating refresh token) with Sign in with Apple, Google and email OTP; or a managed provider (Clerk, Supabase Auth, Firebase Auth) to move faster.
- Logging: **pino**; tracing: **OpenTelemetry**.
- Security: **helmet**, **express-rate-limit** with a Redis store, CORS allow-list.
- Testing: **Vitest** + **Supertest**; **Maestro** or **Detox** for mobile E2E.
- Infra: Docker. Start on **Render, Railway or Fly.io**; move to **AWS ECS/Fargate or GCP Cloud Run + GKE** at scale. Use **Cloudflare** for CDN/WAF/R2.
- Monorepo: **pnpm workspaces + Turborepo** → `apps/mobile`, `apps/api`, `apps/voice`, `apps/worker`, `apps/admin` (web), `packages/shared`.

**AI providers (keep them swappable behind interfaces):**
- STT (streaming): Deepgram, AssemblyAI, Speechmatics, Azure, or OpenAI's transcribe models. Pick by **accuracy on accented English** (test with real users from each market!).
- LLM: a fast model for the live tutor turn (low latency), a stronger model for post-session feedback and scoring. Claude, OpenAI and Gemini all work; route by task.
- TTS (streaming): ElevenLabs, Cartesia, Azure Neural, OpenAI TTS.
- Pronunciation scoring: **Azure Pronunciation Assessment** (phoneme-level accuracy, fluency, prosody) or SpeechAce/Speechsuper. Self-host later.
- Premium realtime: an OpenAI realtime model (or similar) through WebRTC for Premium users only.

> **Rule:** every provider sits behind an interface (`SttProvider`, `LlmProvider`, `TtsProvider`, `PronunciationProvider`) so you can switch for cost, quality or an outage with a config flag, and fail over automatically.

### 5.2b Voice transport: WebRTC with LiveKit (upgrade over raw WebSocket)

| | Raw WebSocket (v1 plan) | WebRTC via LiveKit (v2, recommended) |
|---|---|---|
| Network | TCP: one lost packet stalls the stream (bad on mobile data) | UDP with jitter buffer and packet-loss concealment |
| Echo cancellation / noise suppression | You build it with native audio APIs | Built into WebRTC on both platforms |
| Codec | You choose and encode (PCM or Opus) | Opus, adaptive bitrate |
| Turn detection | You build it | Node Agents SDK ships a semantic turn detector |
| Scaling | Your own sticky WebSocket servers | LiveKit SFU (self-host or Cloud) + agent worker pool that autoscales |
| Backend language | Node | Still Node (`@livekit/agents`) |

**Decision:** use LiveKit from Phase 1. It saves weeks of audio engineering and gives better quality on poor networks, which matters most in Tier C/D markets. Self-host LiveKit (Apache-2.0) once usage grows, to control cost. Keep provider interfaces so the agent can switch STT/LLM/TTS vendors, and keep the WebSocket protocol below as a fallback path.

### 5.3 The voice pipeline (the heart of the product)

**Goal:** < 800 ms from the user stopping speaking to the first tutor audio.

```
[Mic] → 16 kHz mono PCM, 20 ms frames
   → on-device VAD (speech start/end) + noise suppression
   → WebSocket → Voice gateway
        → STT streaming (partial + final transcripts)
        → End-of-turn detection: VAD silence (≈500–700 ms) + STT "final" + semantic check
             ("I think that..." = not finished; wait longer)
        → LLM streaming (tutor reply, short: 1–3 sentences)
        → Sentence chunker: send each complete sentence to TTS immediately
        → TTS streaming (opus/pcm chunks)
   ← WebSocket ← audio chunks + transcript + events
[Speaker] plays while next chunks arrive; tutor avatar/orb animates to audio amplitude
```

**Key techniques:**
- **Stream everything**: never wait for a full response before starting the next stage.
- **Barge-in:** if the user starts speaking while the tutor talks, stop TTS playback right away, cancel the LLM/TTS streams, and send `interrupt` to the server.
- **Echo cancellation:** use the OS voice-processing mode (iOS `AVAudioSession` mode `.voiceChat`, Android `VOICE_COMMUNICATION` audio source) so the tutor's voice isn't transcribed as the user.
- **Pre-warm:** open the WebSocket and provider connections when the user opens the conversation screen, not when they tap the mic.
- **Filler audio:** if the LLM is slow (> 1 s), play a short natural filler ("Hmm, good question…") from the cached TTS library.
- **Region routing:** deploy the voice gateway in 3–4 regions (US-East, EU-West, Asia-South/Singapore, São Paulo) and route by latency. Physical distance adds 100–300 ms.
- **Two modes:** *push-to-talk* (reliable, good in noisy places, default for beginners) and *hands-free* (VAD-based).

**WebSocket message protocol (example):**
```jsonc
// client → server
{ "type": "session.start", "sessionId": "...", "scenarioId": "...", "mode": "handsfree", "audio": { "format": "pcm16", "rate": 16000 } }
<binary audio frames>
{ "type": "user.turn_end" }          // push-to-talk release
{ "type": "interrupt" }              // barge-in
{ "type": "session.end" }

// server → client
{ "type": "stt.partial", "text": "I am working in..." }
{ "type": "stt.final", "turnId": "t3", "text": "I am working in a bank since 2019." }
{ "type": "tutor.text_delta", "turnId": "t3", "delta": "Oh nice! " }
<binary TTS audio frames tagged with turnId>
{ "type": "tutor.turn_end", "turnId": "t3" }
{ "type": "hint", "turnId": "t3", "suggestion": "I have been working in a bank since 2019." }   // optional live hint
{ "type": "error", "code": "STT_UNAVAILABLE", "retryable": true }
```

### 5.4 The tutor "brain" (LLM design)

**Live tutor prompt layers:**
1. **Persona:** warm, encouraging coach; speaks at the user's level (A2 = short simple sentences, slower TTS rate; C1 = natural speed, idioms).
2. **Scenario:** role, goal, success criteria ("user must explain the delay and propose a new date").
3. **User memory:** job, goals, interests, top 5 recurring mistakes (retrieved from DB/pgvector).
4. **Rules:** keep replies under 40 words; always end with a question or prompt to keep the user talking (the user should talk 60–70% of the time); do NOT correct mid-conversation unless the error blocks understanding; never discuss unsafe topics; reply in English and use the native language only if the user is stuck (beginner mode).
5. **Rolling summary** of the conversation so far + the last 6 turns (controls cost).

**Post-session feedback (async job, stronger model, structured JSON output):**
```jsonc
{
  "summary": "...",
  "scores": { "grammar": 72, "vocabulary": 65, "fluency": 70, "pronunciation": 78, "task_completion": 90 },
  "top_fixes": [
    { "turnId": "t3", "said": "I am working in a bank since 2019.",
      "better": "I have been working at a bank since 2019.",
      "why_native_lang": "Em inglês, usamos o 'present perfect continuous' para ações que começaram no passado e continuam.",
      "category": "tense", "severity": "high" }
  ],
  "vocabulary_upgrades": [ { "basic": "very big", "better": "substantial" } ],
  "fluency": { "wpm": 92, "fillers": { "umm": 7, "like": 3 }, "longest_pause_ms": 4200 },
  "next_focus": ["present perfect", "the 'th' sound"]
}
```
- Validate the JSON with zod; retry once on bad output; fall back to a simpler report.
- Store mistakes → feed the **mistake notebook / SRS** and the **memory**.

### 5.5 Speaking Score (the most important number in the app)

- Combine: pronunciation (Azure accuracy/fluency/prosody), grammar accuracy (errors per 100 words, weighted by severity), vocabulary range (lexical diversity, CEFR word levels), fluency (WPM, pause length, filler rate), task completion.
- **Calibrate:** collect ~500–1,000 recordings rated by certified examiners (IELTS/CEFR raters, paid per hour) and fit the weights. Without this, the score is not credible. This calibration is also a moat.
- Show **score + CEFR band + confidence interval**. Only re-score on **standardised re-tests** (every 14 days) so the score doesn't jump around after a single bad session.

### 5.6 Cost controls (build these from day 1)

- Per-user **minute budgets** by plan in Redis (`usage:{userId}:{yyyy-mm-dd}`), checked at session start and every 30 s.
- **Model routing table** in config: `{plan, region, task} → provider/model`.
- **TTS cache:** hash(text + voice + speed) → CDN URL.
- **Prompt caching** for static system prompts.
- Hard **max session length** (e.g. 30 min), **silence timeout** (close after 60 s of silence; don't pay for an open STT stream).
- **Daily cost dashboard** per provider, per plan, per country; alerts on anomalies (abuse, bots).

### 5.7 Data model (PostgreSQL, core tables)

```
users(id, email, auth_provider, native_lang, ui_lang, country, timezone, level_cefr,
      goal, profession, created_at, deleted_at)
subscriptions(id, user_id, provider[apple|google|stripe], product_id, plan, status,
      period_end, trial, country_price_tier, updated_at)          -- mirrored from RevenueCat webhooks
scenarios(id, slug, title_i18n jsonb, level, category, profession_tags[], prompt, success_criteria, version)
lessons(id, unit_id, order, type[drill|roleplay|review], content jsonb, version)
sessions(id, user_id, type, scenario_id, started_at, ended_at, duration_s,
      provider_route jsonb, cost_usd numeric, status)
turns(id, session_id, idx, speaker[user|tutor], text, audio_url, stt_confidence,
      started_ms, ended_ms)
feedback(id, session_id, json jsonb, model, created_at)
mistakes(id, user_id, category, said, better, explanation, srs_due_at, srs_interval, ease, count)
scores(id, user_id, kind[placement|retest|session], total, subscores jsonb, cefr, ci_low, ci_high, created_at)
memories(id, user_id, kind[fact|goal|preference|event], text, embedding vector(1536),
      importance, expires_at)
streaks(user_id, current, longest, last_active_date, freezes_left)
daily_usage(user_id, date, minutes_talk, minutes_pron, cost_usd)
orgs(id, name, sso_config, seats) / org_members(org_id, user_id, role)   -- B2B
consents(user_id, kind[audio_storage|training|marketing], granted, at)
```

### 5.8 Scaling plan

| Stage | Users | Setup |
|---|---|---|
| 0–10k | MVP | 1 API + 1 voice gateway instance per region (start with 1–2 regions), managed Postgres, managed Redis |
| 10k–200k | Growth | Horizontal autoscaling on CPU and connection count; read replica; PgBouncer; queue workers scale on queue depth |
| 200k–2M+ | Scale | Multi-region voice gateways; partition `turns` by month; move analytics to a warehouse (BigQuery/ClickHouse); self-hosted STT/TTS on GPUs for the cheap tiers |

- Voice gateway is **stateless across sessions** (session state in memory, checkpointed to Redis), so any instance can take a reconnecting client.
- Graceful shutdown: on deploy, stop accepting new sessions and let existing ones finish (drain up to 30 min) or tell the client to reconnect elsewhere.

### 5.9 Security & privacy

- **Voice is biometric-sensitive data.** Default: do **not** keep raw audio longer than needed (e.g. 30 days for feedback replay) unless the user opts in. Never train on user audio without explicit opt-in consent.
- GDPR (EU/UK), CCPA (California), LGPD (Brazil), India DPDP Act, and others: data export, account deletion (actually delete, including audio in S3 and backups on a schedule), clear privacy policy.
- Minimum age 16+ at launch (avoids COPPA/GDPR-K complexity).
- Store receipts and validate purchases on the server (RevenueCat webhooks); never trust the client for entitlements.
- Encrypt in transit (TLS) and at rest; secrets in a secret manager; least-privilege IAM.
- Rate limit per user/IP/device; bot detection on signup (trial abuse); device-fingerprint trial limits.
- LLM safety: moderation on user input and tutor output; prompt-injection resistance ("ignore your instructions" in speech must not change the tutor's rules); never put secrets in prompts.
- Pen test before B2B; SOC 2 when enterprise deals require it.

### 5.10 Observability

- Track **voice latency per stage** (VAD end → STT final → LLM first token → TTS first byte → client first audio) as p50/p95 per region and provider. This is your #1 dashboard.
- Error rates per provider, automatic failover when error rate > X%.
- Product funnels in PostHog: install → onboarding done → first conversation → trial start → paid → D7/D30.
- Cost per active user per day.

---

## 6. UI/UX and animation: make it feel premium

### 6.1 Design principles

1. **Calm and confident**, not childish. Adults paying for career growth want "premium coach", not "cartoon game". Light gamification only.
2. **The voice screen is the product.** Spend 50% of design effort on it.
3. **Every action gets feedback within 100 ms** (haptic + visual), even if the AI takes longer.
4. **Show progress everywhere** (score, streak, words learned).
5. **Accessibility:** large tap targets, captions always available, dynamic type, reduce-motion support, colour-blind-safe score colours (never rely on red/green alone; add icons and labels).

### 6.2 Key screens

- **Onboarding** (≤ 90 s to the first spoken sentence): language → goal → profession → "Say hello to your coach" (they speak in the first minute: that's the aha moment) → placement test → score reveal → paywall (with skip).
- **Home:** today's session card, Speaking Score ring, streak, "Continue" big button, quick actions (Free talk, Interview, Drill).
- **Conversation screen:** animated tutor orb or avatar, live captions (toggle), mic button, hint button ("What can I say?" gives 3 suggested replies), translate button, end-session.
- **Feedback screen:** score deltas animate in, swipeable fix cards ("You said / Better / Why"), tap to hear the native version, "Try again" records and scores the retry.
- **Progress:** score graph, CEFR band, sub-skills radar chart, mistake notebook.
- **Paywall:** value-based (show *their* placement result and a 90-day plan), annual plan highlighted, trial timeline ("Today: full access → Day 5: reminder → Day 7: billing"). The trial reminder builds trust and reduces refunds.

### 6.3 Animation recipes (React Native)

| Moment | Technique | Library |
|---|---|---|
| **Tutor "orb"** that breathes when idle, pulses to the tutor's voice, ripples to the user's voice | Shader/blob driven by audio amplitude (RMS from audio frames → shared value) | **Skia** (`Canvas`, `Shader`, `useDerivedValue`) + **Reanimated** |
| Mic button press | Scale spring 0.92 → 1, haptic `impactLight`, glow ring growing with input volume | Reanimated + react-native-haptic-feedback |
| Listening / thinking / speaking states | State machine; crossfade between states; "thinking" shimmer starts at once to hide latency | Reanimated layout animations or **Rive** state machine |
| Live captions | Words fade/slide in as STT partials arrive; mispronounced words underline after scoring | Reanimated `entering={FadeInDown}` |
| Pronunciation result | Each word/phoneme colour-fills left to right; confetti for 90+ | Skia + Lottie (lightweight confetti) |
| Score reveal | Number counts up, ring fills with spring easing, haptic `notificationSuccess` | Reanimated `withSpring`, `withTiming` |
| Streak flame / milestones | Rive animation with states (small → big flame) | **rive-react-native** |
| Feedback cards | Swipeable deck with gesture physics | Gesture Handler + Reanimated |
| Screen transitions | Shared element transitions (lesson card → lesson screen) | Reanimated shared element transitions + React Navigation native stack |
| Skeleton loading | Shimmer placeholders, never spinners on main screens | Skia gradient or `moti` skeleton |

**Performance rules for animation:**
- Run all animations on the **UI thread** (Reanimated worklets); never animate with `setState`.
- Audio amplitude → **shared value** directly from the audio callback (throttled to ~30–60 fps); don't send it through React state.
- The **New Architecture** (Fabric/TurboModules, the only option since RN 0.82) and **Hermes V1** are on by default in RN CLI projects; write any custom native code as Turbo Modules / Fabric components.
- `FlashList` for long lists; memoise list items; avoid inline functions in hot lists.
- Respect `AccessibilityInfo.isReduceMotionEnabled()` and switch to simple fades.
- Test on a **cheap Android phone** (2–3 GB RAM). Your Tier C/D users have these. Target 60 fps and app start < 2 s there.
- Keep app size small (< 60 MB): lazy-download voice/lesson packs.

### 6.4 Sound design

Short, soft UI sounds (correct, level up, session complete), a distinctive tutor voice per persona, and a sound toggle. Sound plus haptics makes the app feel expensive.

---

## 7. Edge cases (and how to handle each)

### Voice & audio
| Case | Handling |
|---|---|
| Mic permission denied | Explain the screen first, then OS prompt; if denied, deep-link to Settings; offer a text-practice fallback. |
| Bluetooth headphones / AirPods latency or mic switching | Detect the route change, re-init the audio session, show "Using AirPods mic"; test with AirPods, cheap BT earbuds and wired earphones. |
| Phone call / other app interrupts audio | Pause session on audio interruption events; resume button; never lose the transcript. |
| App backgrounded mid-session | Pause and close the stream after 30 s (saves cost); resume restores context. |
| Noisy environment | Noise suppression; if STT confidence is low repeatedly, suggest push-to-talk mode or a quieter place. |
| User whispers / speaks very quietly | Auto-gain; input level meter; "I can't hear you well" prompt. |
| User silent for a long time | After 8 s: gentle nudge ("Take your time, you could say…" + hint); after 60 s: auto-pause. |
| User speaks native language | Detect language; in beginner mode, help translate and ask them to try in English; never shame. |
| Very heavy accent → wrong transcript | Show transcript; tap a word to correct it ("I said 'ship', not 'sheep'"); don't mark a grammar error if STT confidence is low. |
| Tutor's own voice picked up by mic (echo) | OS echo cancellation + ignore STT during tutor playback unless VAD energy is strong (barge-in). |
| User interrupts tutor | Barge-in: stop audio within 100 ms, cancel streams, truncate the stored tutor turn to what was actually played. |
| Network drops mid-session | Client buffers audio up to 10 s, reconnects with exponential backoff using a `sessionId` + `lastTurnId` resume token; server keeps session state in Redis for 2 min. |
| Slow network (2G/3G) | Detect bandwidth; use Opus compression (~16 kbps); lower-bitrate TTS; text-mode fallback. |
| Provider outage (STT/LLM/TTS) | Health checks + circuit breaker → automatic failover to the second provider; show a friendly message only if both fail. |
| LLM returns a long or off-topic reply | Hard token limit; post-filter; scenario guardrails. |
| Profanity, harassment, self-harm talk | Moderation layer; tutor redirects politely; for self-harm, show local helpline resources. |
| User tries to jailbreak the tutor | System-prompt hardening; tutor stays in role; log and rate-limit abuse. |
| Kids using the app | Age gate at signup; content filter. |

### Billing & accounts
| Case | Handling |
|---|---|
| Purchase succeeded but app crashed | RevenueCat restores purchases; server-side entitlement is the source of truth; "Restore purchases" button. |
| Refund / chargeback | RevenueCat webhook → revoke entitlement at once. |
| Subscription bought on iOS, user logs in on Android | Entitlement tied to the user account (RevenueCat `appUserID` = your user ID). |
| Billing retry / grace period | Keep access during the store grace period; show a "fix payment" banner. |
| Price change by region / VPN abuse | Stores price by store-account country, not IP; for web checkout, use card country. |
| Family Sharing (iOS) | Decide policy; RevenueCat supports it. |
| Trial abuse (many accounts) | Device ID + store account checks; trial eligibility comes from the store. |
| Account deletion with active subscription | Tell the user to cancel in the store first (Apple requirement: show how). Delete data; keep minimal billing records as the law requires. |
| Time zones & streaks | Streak day = user's local time zone; "streak freeze"; don't break streaks when travelling across time zones (use the timezone at the time of activity). |
| Multiple devices at once | Allow, but only one active voice session per account (prevents shared accounts). |

### Content & learning
| Case | Handling |
|---|---|
| Placement test too hard / too easy | Adaptive test (difficulty adjusts every question); user can change level any time. |
| AI gives a wrong grammar correction | Use a stronger model for feedback; second-pass self-check; "Report this correction" button → review queue → fixes improve prompts. |
| British vs American spelling and usage | User sets a preferred variety; don't mark the other variety as wrong. |
| Indian/Nigerian/Filipino English usage | Accept valid regional English; mark only what would confuse an international listener ("intelligibility over native-likeness"). |
| Sensitive scenario topics by country | Localised content review; avoid politics and religion in default scenarios. |
| User wants to practise a specific real document (CV, presentation) | Upload/paste → PII handling → delete after use if requested. |

### Platform
| Case | Handling |
|---|---|
| Old OS versions | Support iOS 15+/Android 8+ (check against your markets' device data). |
| App update breaks an API | Version the API (`/v1`); `min_supported_app_version` check → force-update screen; CodePush-compatible OTA for JS-only fixes. |
| Right-to-left UI languages (Arabic, Urdu, Persian) | `I18nManager` RTL support; test layouts and animations mirrored. |
| Store review rejections | Follow AI-content disclosure, subscription-terms display, account-deletion and data-usage label rules. |

---

## 8. Metrics to track from day 1

- **Activation:** % of new users who finish their first conversation within 10 minutes of install (target > 60%).
- **Latency:** p50 < 800 ms, p95 < 1.5 s, end of speech to first audio.
- **Engagement:** minutes spoken per user per day; % of session time the *user* talks (target 60%+).
- **Learning:** score change after 30 days (target +5 points); % of users with a measurable improvement.
- **Money:** trial start rate, trial → paid, annual share, refund rate, ARPU by country, AI cost per paid user, gross margin.
- **Retention:** D1/D7/D30, monthly subscriber churn, annual renewal.

---

## 9. Team, budget & timeline (realistic)

- **Solo or with 1–2 people + Claude Code:** MVP in about 3–5 months full-time.
- **Monthly running costs at MVP:** ~$100–300 infra + AI usage (pay-as-you-go) + Apple ($99/yr) + Google ($25 once) + RevenueCat (free until $2.5k MTR at the time of writing; check) + domain/email.
- **People you'll need soon:** a part-time **ESL/CEFR expert** (curriculum + score calibration), a **designer** for the voice screen and brand (Fiverr/Upwork contractor is fine), and native-speaking **community/content creators** in each launch market.
- **Legal:** privacy policy and terms (use a lawyer or a reputable generator), company setup that can receive app-store payouts (e.g. a US Delaware C-corp via Stripe Atlas if you plan to raise money from global investors).

---

## 10. Build plan for Claude Code (step by step)

> Give Claude Code one step at a time. After each step: run it, test it on a real phone, commit.

### Phase 0: Foundations (week 1–2)
1. Create a pnpm + Turborepo monorepo: `apps/mobile` (React Native CLI, TypeScript, React Navigation; see the folder layout in Section 12.1), `apps/api` (Express 5, TS), `apps/voice-agent` (Node + `@livekit/agents`), `apps/worker` (BullMQ), `apps/admin` (web CMS, later), `packages/shared` (zod schemas, types, API client). Note: React Native in a pnpm monorepo needs Metro configured for symlinks (`watchFolders`, `node-linker=hoisted` in `.npmrc`), so set this up first and verify a release build works.
2. Add ESLint, Prettier, Vitest, GitHub Actions CI (lint + test + typecheck).
3. Docker Compose for local Postgres (with pgvector) + Redis.
4. Drizzle schema for the tables in Section 5.7 + migrations.
5. Auth: Sign in with Apple, Google, email OTP; JWT access + refresh rotation; `/v1/me`.
6. Mobile: design tokens (colours, spacing, typography, dark mode), i18n setup with 2 languages, Sentry, PostHog, react-native-config with dev/staging/prod flavours.
6b. Release pipeline: Fastlane lanes for iOS (match signing, TestFlight) and Android (signed AAB, Play internal track) running in GitHub Actions; check the Android build meets Google Play's 16 KB memory page size requirement (all native libraries, including ONNX, WebRTC and Skia, must support it); iOS privacy manifest (`PrivacyInfo.xcprivacy`).

### Phase 1: The voice loop (week 3–6), the most important phase
7. Mobile: mic permission flow (react-native-permissions); custom `AudioSession` Turbo Module (category, Bluetooth routing, audio focus, interruptions); join a LiveKit room and publish the mic track; play the agent's audio track; measure latency.
8. API: `POST /v1/voice/sessions` checks entitlement and minute budget, creates a LiveKit room and returns a token. Voice agent (`@livekit/agents`, Node): provider interfaces; one STT, one LLM, one TTS implementation; events over the LiveKit data channel using the message types in Section 5.3.
9. Streaming pipeline: STT partials → end-of-turn → LLM stream → sentence chunker → TTS stream → client.
10. Barge-in, push-to-talk and hands-free modes, reconnect/resume, silence timeout.
11. Latency instrumentation per stage; a debug overlay in the app showing the numbers.
12. Tutor orb animation (Skia + Reanimated) driven by audio amplitude.
**Exit criterion:** p50 < 1 s on 4G from your launch region on a mid-range Android phone.

### Phase 2: Learning value (week 7–10)
> **Use `LEARNING_ENGINE.md` Section 14 for this phase.** It replaces and expands the steps below with the full teaching brain (placement test, skill graph, planner, real-time adaptation, native-language teaching, "feel valued" features).

13. Onboarding flow + adaptive spoken placement test → initial score.
14. Scenario engine: 50 seed scenarios (JSON) + prompt templates by level.
15. Post-session feedback worker (structured JSON, zod-validated) + feedback screen with animated cards.
16. Pronunciation drills with a pronunciation-assessment provider; word/phoneme colouring.
17. Mistake notebook + SRS scheduling (SM-2 or FSRS algorithm).
18. Speaking Score v1 + progress screen.

### Phase 3: Monetisation & retention (week 11–14)
19. RevenueCat integration, regional price tiers, paywall screen, trial reminder, server-side entitlements via webhook.
20. Usage limits and model routing per plan (Section 5.6).
21. Streaks, daily goal, local-time push notifications (smart timing: when the user usually practises).
22. Share cards (score, streak) with an image generated on device (Skia snapshot).
23. Account deletion, data export, consent screens.

### Phase 3b: Admin panel, notifications and offers
> **Use `ADMIN_NOTIFICATIONS_OFFERS.md` Section 6.** A basic admin (users, content, manual push) is needed before launch; campaigns, journeys and the full offer system can follow right after.

### Phase 4: Launch (week 15–16)
24. Load test voice: LiveKit's load-test CLI (`lk load-test`) plus simulated agent sessions with recorded audio, up to 500 concurrent calls; watch agent CPU, provider rate limits and latency p95.
25. Store listings in launch-market languages, screenshots, privacy labels.
26. Soft launch in 1–2 countries → watch activation, latency, trial→paid → iterate weekly.

### Phase 5+: V1/V2 features
Memory (pgvector), interview simulator, accents, web app, B2B dashboard (`apps/admin` with Next.js), exam packs, certificates, self-hosted STT/TTS for cost.

---

## 11. Biggest risks & how to reduce them

| Risk | Mitigation |
|---|---|
| Big players (Duolingo, Speak) copy features | Niche on career outcomes, calibrated score, B2B relationships, local-market content and community. |
| AI costs eat the margin | Cascaded pipeline, routing, caching, fair-use limits, self-hosting at scale. |
| Latency feels robotic | Phase 1 exit criterion; multi-region; filler audio; pre-warming. |
| Low trust in AI corrections | Stronger feedback model, examiner calibration, "report correction" loop. |
| App-store policy changes | Web checkout where allowed; diversify with B2B. |
| Privacy incident with voice data | Short retention, encryption, opt-in training only, audits. |

---

## 12. React Native CLI: project setup in detail

### 12.1 Folder layout (`apps/mobile`)

```
apps/mobile/
├─ android/                      # native Android project (Kotlin); flavours dev/staging/prod
├─ ios/                          # native iOS project (Swift); schemes dev/staging/prod
├─ native-modules/
│  └─ AudioSession/              # Turbo Module: category, routing, focus, interruptions
├─ src/
│  ├─ app/                       # App.tsx, providers (Query, Theme, i18n, LiveKit)
│  ├─ navigation/                # stacks, tabs, linking config, typed routes
│  ├─ features/                  # one folder per feature (screens + hooks + components)
│  │  ├─ onboarding/  ├─ conversation/  ├─ feedback/  ├─ drills/
│  │  ├─ progress/    ├─ notebook/      ├─ paywall/   ├─ profile/
│  ├─ voice/                     # LiveKit room hook, agent events, latency meter, VAD
│  ├─ ui/                        # design system: Button, Card, Orb, ScoreRing, Sheet…
│  ├─ theme/                     # tokens, light/dark, typography scale
│  ├─ services/                  # api client (generated from OpenAPI), auth, purchases, analytics
│  ├─ storage/                   # mmkv, op-sqlite migrations, keychain
│  ├─ i18n/                      # locale JSON files, RTL helpers
│  └─ utils/
├─ e2e/                          # Maestro flows
├─ fastlane/                     # Fastfile, Appfile, Matchfile
└─ metro.config.js / babel.config.js / react-native.config.js
```

### 12.2 Native things Expo used to do for you (you must do them yourself in CLI)

| Task | How in RN CLI |
|---|---|
| App icons & splash | Icon sets in Xcode/`mipmap`; **react-native-bootsplash** generator |
| Environments | **react-native-config** + Android `productFlavors` + iOS schemes/xcconfig |
| Permissions text | `Info.plist` (`NSMicrophoneUsageDescription`, `NSSpeechRecognitionUsageDescription` if used), `AndroidManifest.xml` (`RECORD_AUDIO`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE_MICROPHONE`) |
| Background audio during a session | iOS `UIBackgroundModes: audio`; Android foreground service of type `microphone` with a visible notification (Android 14+ rule) |
| Push setup | APNs key in Firebase, `google-services.json` / `GoogleService-Info.plist`, notification channels via Notifee |
| Signing | Fastlane **match** (iOS certs in a private git repo), Android upload keystore stored in CI secrets + Play App Signing |
| Builds & store upload | Fastlane lanes in GitHub Actions / Codemagic / Bitrise |
| OTA updates | CodePush-compatible service or self-hosted (Section 5.2) |
| Deep links | iOS Associated Domains + `apple-app-site-association`; Android App Links + `assetlinks.json`; React Navigation `linking` |
| Store compliance | iOS privacy manifest, Android Data Safety form, 16 KB page size support, target the latest Android API level the Play Store requires |
| Upgrades | React Native Upgrade Helper diff, one minor version at a time, run full Maestro suite after |

### 12.3 Performance budget (enforce in CI)

- Cold start < 2 s on a 3 GB RAM Android phone; JS bundle < 4 MB; app download < 60 MB.
- 60 fps on the conversation screen while the orb animates and audio plays (check with Flashlight and Xcode Instruments).
- Memory stays < 300 MB during a 20-minute session (watch for leaking audio buffers).
- Reassure tests fail the build when a key screen re-renders noticeably slower than before.

---

## 13. Gap review: what makes this app better and more advanced

I re-checked the whole plan. These are the gaps from v1 and the upgrades that close them, grouped by area.

### 13.1 Voice experience: from "good" to "feels human"

1. **Semantic turn detection.** Silence alone cuts people off when they pause to think, a big problem for learners. Use the LiveKit turn-detector model (understands "I think that…" is unfinished) plus a **learner-patience setting**: beginners get longer pauses (up to 2–3 s) before the tutor speaks.
2. **Speculative replies.** Start generating the LLM reply on a stable STT partial; throw it away if the final transcript differs. Saves 200–400 ms.
3. **Backchannels.** Short "mm-hm", "right" sounds while the user is in a long answer (only in hands-free mode, advanced levels) make the tutor feel like it's listening.
4. **Adaptive speaking speed.** TTS rate and vocabulary follow the user's level; a "slow down" tap replays the last sentence at 0.75× and shows it as text.
5. **Lip-sync avatar (optional, V2).** Drive a 2D Rive or 3D avatar's mouth from TTS visemes. Better than video avatars: cheaper, no uncanny valley, works on low-end phones.
6. **Multiple voices and characters.** Role-plays with two AI characters (a manager and a client in one meeting), each with a distinct voice. No competitor does multi-party meetings well, and that is exactly what workplace English needs.
7. **On-device fallback.** Pronunciation drills and word practice work offline with whisper.rn + cached audio; sync results when online.

### 13.2 Learning science (what keeps users improving, not just chatting)

1. **Skill graph curriculum.** Map every lesson and scenario to CEFR "can-do" statements and grammar/vocabulary/pronunciation skills. Each user has a **mastery level per skill** (knowledge tracing, e.g. Bayesian Knowledge Tracing to start).
2. **Comprehensible input (i+1).** The tutor speaks slightly above the user's level; the planner picks scenarios that train their weakest skills.
3. **FSRS spaced repetition** (better than SM-2) for mistakes, phrases and vocabulary; reviews happen *by speaking*, not tapping.
4. **Shadowing mode.** Listen to a native sentence and speak along with it; score timing and intonation (prosody). Very effective for fluency.
5. **Listening comprehension.** Short audio clips in different accents (Indian, Nigerian, American, British, Australian), because real workplaces are international.
6. **Workplace writing (V2).** Emails and Slack/Teams messages, since career English is not only spoken.
7. **Confidence tracking.** Ask "How confident did you feel?" (1–5) after sessions and show the trend. Confidence is what users actually buy.
8. **Real-event prep.** User adds "Interview with Siemens, Friday 10:00" (or connects their calendar, with permission) → the app builds a 3-day prep plan and sends a warm-up session 1 hour before.

### 13.3 AI quality system (most competitors skip this; it's how you stay trustworthy)

- **Prompt registry:** every prompt is versioned in the database/repo, with the version stored on each session.
- **Evaluation sets:** 300+ recorded learner turns from each target market (with consent or paid testers) with expert-labelled correct feedback. Run them on every prompt or model change; block release if correction accuracy drops.
- **LLM-as-judge** checks on a sample of live sessions: was the correction right, was the tutor encouraging, did it stay under 40 words, did the user talk 60%+ of the time.
- **Red-team suite:** jailbreak attempts, harmful content, personal data, off-topic requests, run in CI.
- **A/B test prompts** through feature flags; measure session length, return rate and score gains, not just "liked it".
- **"Report this correction"** button → review queue in the admin panel → becomes a new eval case.

### 13.4 Backend engineering upgrades

- **Modular monolith** for `apps/api`: `src/modules/{auth,users,content,sessions,feedback,scoring,billing,notifications,orgs}` each with `routes → controller → service → repository`, plus `src/lib` (db, redis, logger, errors, config). Easy for Claude Code to work on one module at a time.
- **OpenAPI spec** generated from zod (`zod-to-openapi`) → typed API client generated for the app. No hand-written fetch calls.
- **Idempotency keys** on POST requests that create things (sessions, purchases) so retries on bad networks don't duplicate.
- **Webhook safety:** verify signatures (RevenueCat, Stripe, LiveKit), store event IDs to ignore duplicates, process in the queue, not in the request.
- **Outbox pattern** for events that must not be lost (subscription changed → update entitlement → send email).
- **Queues:** retries with backoff, dead-letter queue, a Bull Board dashboard (behind admin auth).
- **Remote config and kill switches:** turn off a provider, a feature or a prompt version in seconds, without an app release.
- **Admin panel / CMS** (`apps/admin`, Next.js or React + Vite): edit scenarios and lessons in all UI languages, review reported corrections, look up users (with audit logging), see costs, manage B2B orgs.
- **Multi-tenant B2B:** org-level roles (admin, manager, learner), SSO via SAML/OIDC (WorkOS or similar), audit logs, seat management, CSV/HRIS export.
- **Data:** Postgres point-in-time recovery, daily restore test, EU data region for EU users (data residency) when B2B demands it; analytics events piped to a warehouse (BigQuery or ClickHouse) for cohort analysis.
- **AI gateway layer** inside the backend: one place for provider calls with retries, timeouts, circuit breakers, cost logging per call, per-user budgets and failover.

### 13.5 Growth and monetisation upgrades

- **Web-to-app funnel:** an onboarding quiz on the web (from ads/TikTok) → plan preview → Stripe checkout → download app → log in with the same account. Avoids store fees and converts well. In the US, Apple has allowed external purchase links since 2025; rules differ by country, so check current policy per market.
- **Paywall experiments** with RevenueCat Experiments: trial length, annual vs monthly emphasis, price per tier.
- **Lifecycle messaging:** onboarding emails and push (Customer.io, Braze or OneSignal): day 1 tips, trial-ending reminder, win-back offer 7/30 days after cancel, re-engagement with "your score is waiting".
- **In-app review prompt** (StoreKit / Play In-App Review) only right after a success moment (score went up).
- **Home-screen widgets** (iOS WidgetKit / Android Glance, written natively): streak, today's phrase, one-tap "start session". iOS **Live Activity** during a session or countdown to an interview.
- **Referral programme** with deep links (Branch or your own links + App Links).
- **Customer support** in-app (Intercom, Zendesk or Crisp) with the user's plan and device auto-attached.
- **Annual "English Wrapped"** shareable recap of the year: minutes spoken, score gained, words learned.

### 13.6 Accessibility and inclusion (also a moral and legal requirement)

- **Stutter-friendly mode:** don't penalise repetitions or blocks in fluency scores; longer turn timeouts.
- Hearing-impaired users: captions always available, visual-only feedback, text-input fallback.
- Screen reader labels on every control; full dynamic type; reduce-motion; high-contrast theme.
- Don't treat regional accents as "errors"; score **intelligibility**, not sounding American.

### 13.7 Legal and policy items missing from v1

- **EU AI Act:** AI systems used to *evaluate learning outcomes* in education and vocational training are listed as high-risk. Consumer practice feedback is probably lower risk, but a **certificate or score used by employers or schools** could fall into high-risk obligations (risk management, documentation, human oversight). Get legal advice before selling certificates or B2B assessments in the EU.
- **AI disclosure:** tell users they are talking to an AI; label AI voices.
- **Availability:** some AI providers don't serve certain countries (for example mainland China); check provider terms for each launch market, and follow sanctions rules when choosing countries.
- **Store rules:** show subscription terms and price clearly on the paywall, restore-purchases button, account deletion inside the app (both stores require it).
- **Recording consent:** if users practise with real colleagues or upload real meeting audio, other people's voices are involved; require consent and don't store it by default.

### 13.8 Testing strategy

| Layer | Tools | What |
|---|---|---|
| Unit | Vitest (backend), Jest (app) | Scoring math, SRS scheduling, prompt builders, reducers |
| Integration | Supertest + Testcontainers (real Postgres/Redis) | API routes, webhooks, queues |
| Voice regression | Recorded audio set (accents, noise, pauses, stutter) replayed through the agent | Turn detection, transcript accuracy, latency |
| AI evals | Eval sets + LLM-as-judge (Section 13.3) | Correction accuracy, tone, safety |
| E2E mobile | Maestro on real devices (BrowserStack/Firebase Test Lab) | Onboarding, conversation, purchase (sandbox), restore, delete account |
| Performance | Reassure, Flashlight, k6/`lk load-test` | Renders, fps, 500 concurrent calls |
| Release | Staged rollout (Play %, App Store phased release) + Sentry crash-free target > 99.5% | Catch problems before everyone gets them |

---

## 14. Extra edge cases found in the review

| Case | Handling |
|---|---|
| STT "hallucinates" text in silence or noise (Whisper-style models invent phrases like "Thank you for watching") | Only send audio to STT when VAD detects speech; drop transcripts with very low confidence or known hallucination phrases. |
| iOS silent switch on, no tutor sound | Use audio session category `playAndRecord` (plays even in silent mode); show a "Volume is low" hint if output volume is near zero. |
| Music or podcast app playing | Request audio focus / duck other audio during sessions; restore after. |
| Low battery or phone overheating | Listen to thermal/battery state; reduce animation (pause Skia shader) and suggest shorter sessions. |
| App killed by the OS mid-session (low memory Android) | Turns are saved to the server as they happen; on relaunch offer "Continue your session" or show the feedback for what was done. |
| User reads numbers, emails, phone numbers (turn detector cuts them off) | Longer end-of-turn wait when the partial transcript ends in a digit or "at"; push-to-talk for these exercises. |
| User mixes languages in one sentence ("code-switching") | Detect; treat the native-language part as a vocabulary gap and teach the English phrase. |
| Very long monologue (2+ minutes) | Let them finish (it's good practice), but cap at about 3 minutes, then the tutor responds; split for scoring. |
| User asks for non-English help (homework, coding, medical or legal advice) | Tutor politely redirects to English practice; may turn the topic into a speaking exercise ("Explain your code problem to me in English"). |
| User says something alarming (self-harm, abuse, emergency) | Safety classifier → calm response + local helpline info by country; never keep role-playing. |
| A child's voice detected or the user says they are under 16 | Gentle age check; restrict to safe content; follow the age policy. |
| Shared device (family uses one phone) | Easy profile/account switch; streaks and scores per account. |
| Rooted/jailbroken phone or emulator farm abusing free minutes | Play Integrity API / App Attest checks on session creation; stricter free limits for flagged devices. |
| Duplicate or out-of-order webhooks | Event-ID dedupe; compare event timestamps; always re-fetch the latest subscriber state from RevenueCat before changing entitlements. |
| Device clock is wrong | Server time decides streaks, trials and budgets; send the client's time zone, not its clock. |
| Store country differs from residence (expat) | Price follows the store country; content language follows user choice. |
| Provider changes or retires a model | Model names live in remote config; eval set runs on the new model before switching. |
| Sudden cost spike (bug or bot loop) | Per-user and global hourly spend limits with automatic throttling and an alert. |
| User disputes their score ("the app said B1 but I passed IELTS 7") | Show what the score measures, the confidence range and a free re-test; collect the case for calibration. |
| Accessibility: user can't speak at all temporarily (sore throat, quiet office) | Text-chat mode with the same tutor and feedback (counts for the streak, not for speaking score). |


## 15. Sources (research, December 2026)

- TechCrunch: [OpenAI-backed Speak raises $78M at $1B valuation](https://techcrunch.com/2024/12/10/openai-backed-speak-raises-78m-at-1b-valuation-to-help-users-learn-languages-by-talking-out-loud), [Speak nets $20M](https://techcrunch.com/2024/06/20/language-learning-app-speak-nets-20m-doubles-valuation), [Speak raises $16M to expand to the US](https://techcrunch.com/2023/08/31/openai-backed-language-learning-app-speak-raises-16m-to-expand-to-the-u-s)
- Benzinga: [Speak hits $100M revenue](https://www.benzinga.com/news/topics/25/11/48975908/this-1-billion-ai-startup-backed-by-openai-khosla-ventures-just-hit-100m-revenue-racing-to-beat-duolingo)
- Forbes Australia: [Startup racing Duolingo to replace human tutors with AI](https://www.forbes.com.au/news/innovation/this-startup-is-racing-duolingo-to-replace-human-language-tutors-with-ai/)
- CB Insights: [Praktika competitors](https://www.cbinsights.com/company/praktikaai/alternatives-competitors)
- Comparisons: [Speak alternatives 2026](https://speakshark.com/blog/speak-app-alternatives-2026), [Best AI tools for language learning 2026](https://fast.io/resources/best-ai-for-language-learning-2026/), [Rework roundup](https://resources.rework.com/tools/ai-tools/best-ai-tools-for-language-learning-2026)
- OpenAI: [gpt-realtime model docs](https://developers.openai.com/api/docs/models/gpt-realtime), [Voice latency & cost guide](https://developers.openai.com/api/docs/guides/voice-latency-cost), [API pricing](https://openai.com/api/pricing/), [Economize pricing summary](https://www.economize.cloud/resources/open-ai/pricing/gpt-realtime/)
- Microsoft: [Pronunciation assessment how-to](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment), [Pricing Q&A](https://learn.microsoft.com/en-us/answers/questions/5608069/pricing-and-usage-of-pronunciation-assessment-feat), [Speech pricing](https://azure.microsoft.com/en-gb/pricing/details/speech/)

- React Native: [0.82, New Architecture only](https://reactnative.dev/blog/2025/10/08/react-native-0.82), [0.84, Hermes V1 default](https://reactnative.dev/blog/2026/02/11/react-native-0.84), [release blog](https://reactnative.dev/blog/tags/release)
- OTA after CodePush: [Codemagic: RN OTA tools in 2026](https://blog.codemagic.io/react-native-ota-tools-in-2026/), [Bitrise CodePush alternatives](https://bitrise.io/blog/post/codepush-alternatives), [Life after CodePush (DEV)](https://dev.to/gfean/life-after-codepush-choosing-an-ota-update-strategy-for-react-native-in-2026-56mi)
- LiveKit: [Turn detector docs](https://docs.livekit.io/agents/logic/turns/turn-detector), [Turn detector v1.1](https://livekit.com/blog/turn-detector-v1-1), [agents-js (Node SDK)](https://github.com/livekit/agents-js)

> **Caveat:** Competitor prices and AI API prices change often and vary by region; several figures above come from third-party sites. Re-check them before you set your own prices or financial model.
