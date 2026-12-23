# The Learning Engine: How the App Thinks, Plans, Teaches and Cares

*Companion to `BLUEPRINT.md`. This file describes the "teaching brain": how the app learns who you are, finds your level, plans your path, teaches each skill, adapts in real time, speaks your language, and makes you feel valued. Version 1, December 2026.*

> **For Claude Code:** Section 14 lists the build steps. The algorithms (Sections 3–6) live in a separate `packages/learning-engine` TypeScript package with no network or database code, so they can be unit-tested on their own.

---

## 0. The one idea behind everything

People don't pay for "AI English lessons". They pay for **a better version of themselves**: the person who speaks up in the meeting, passes the interview, and isn't embarrassed on the phone.

So every part of the app answers three questions for the learner, every day:

1. **"Does it understand me?"** It knows my goal, my job, my language, my level and my fears.
2. **"Am I getting better?"** I can *see* and *hear* my progress, with proof.
3. **"Is it worth my time and money?"** Every session gives me something I can use tomorrow.

If the answer to all three is "yes", people stay, pay and tell their friends. Everything below is how we make the answer "yes" for **one specific person**, in **their own language**.

---

## 1. The Learner Model: what the app knows about each person

The app keeps a living profile of each learner. Every decision (what to teach, how fast to talk, when to correct, what to praise) reads from it.

```ts
type LearnerModel = {
  // Who they are
  nativeLanguage: string;            // "pt-BR", "hi", "ja", "ar-EG"… (BCP-47)
  otherLanguages: string[];          // helps with transfer (e.g. knows Spanish → Latin vocabulary)
  uiLanguage: string;                // usually = native, can differ
  country: string; timezone: string;
  profession?: string; industry?: string;
  goal: 'interview' | 'work_meetings' | 'presentations' | 'customer_calls'
      | 'move_abroad' | 'exam' | 'travel' | 'daily_life' | 'study';
  goalDetail?: string;               // "Nurse applying to NHS UK, interview in March"
  targetDate?: string;
  motivation: string[];              // "promotion", "confidence", "children's school"…
  interests: string[];               // football, cooking, tech… used in conversation topics

  // What they can do (estimated, with uncertainty)
  overall: { cefr: CEFR; score: number; ci: [number, number] };
  skills: Record<SkillId, { mastery: number; confidence: number; lastSeen: string }>;
  subScores: { pronunciation: number; grammar: number; vocabulary: number;
               fluency: number; listening: number; interaction: number };

  // How they learn
  preferredSessionMinutes: 5 | 10 | 15 | 20;
  bestPracticeTime?: string;         // learned from behaviour
  correctionIntensity: 'gentle' | 'balanced' | 'strict';   // user choice
  supportLanguageLevel: 0 | 1 | 2 | 3; // how much native language to use (fades over time)
  accentPreference: 'us' | 'uk' | 'au' | 'in' | 'neutral';
  patienceMs: number;                // how long to wait before the tutor speaks

  // How they feel
  confidenceSelfRating: number[];    // 1–5 after sessions, trend matters
  anxietyFlags: string[];            // "freezes when interrupted", "worried about accent"
  frustrationEvents: number;         // recent rage-quits, "I don't understand" moments

  // Memory
  facts: Memory[];                   // "daughter named Ana", "works at a bank", "interview Friday"
  recurringErrors: ErrorPattern[];   // with counts, last seen, first seen, fixed?
  wins: Win[];                       // things to celebrate later
};
```

**Rules:**
- The learner can **see and edit** everything the app "knows" about them (Profile → "What my coach knows"). This builds trust and respects privacy.
- Every estimate keeps an **uncertainty value**. New users have wide uncertainty, so the app explores more; long-time users have narrow uncertainty, so the app focuses.

---

## 2. The Skill Map: what "knowing English" means, broken into pieces

You can't teach "English". You teach thousands of small skills. We build a **skill graph** of about 800–1,500 nodes, aligned to the **CEFR** (Common European Framework of Reference, A1–C2, and its 2020 Companion Volume "can-do" descriptors), which is the global standard that IELTS, TOEFL, Cambridge and employers understand.

### 2.1 Node types

| Type | Examples | Count (approx.) |
|---|---|---|
| **Can-do goals** (the outcomes) | "Can introduce myself and my job" (A1), "Can explain a problem and propose a solution in a meeting" (B1), "Can negotiate politely and handle objections" (B2) | ~150 |
| **Communicative functions** | Agreeing/disagreeing, asking for clarification, interrupting politely, giving bad news | ~120 |
| **Grammar** | Present simple, present perfect vs past simple, conditionals, passive, modal verbs for politeness | ~150 |
| **Vocabulary sets** | General frequency bands (top 1k, 2k, 3k… words) + domain sets (IT, nursing, sales, hospitality, finance) + phrasal verbs + collocations | ~400 |
| **Pronunciation** | Each English phoneme (/θ/, /v/–/w/, /ɪ/–/iː/), word stress, sentence stress, intonation, connected speech, final consonants | ~80 |
| **Pragmatics & register** | Formal vs casual, softening ("Could you possibly…"), small talk norms, email vs speech | ~60 |
| **Listening** | Different accents, fast speech, numbers, phone audio quality | ~50 |
| **Fluency strategies** | Filler phrases that sound natural ("Let me think…"), paraphrasing when you don't know a word, buying time | ~30 |

### 2.2 Edges (relationships)

- **Prerequisite:** "Present perfect" needs "past participles" first.
- **Supports:** "Explaining delays" (can-do) uses "present perfect", "because/so", "apologising", project vocabulary.
- **Goal relevance weight:** each node has a weight per goal. For `interview`, "talking about strengths/weaknesses" = 1.0; for `travel`, it's 0.1.

### 2.3 Where content comes from

- **Graph and can-do statements:** written once by an ESL/CEFR expert (part-time contractor), stored as JSON/YAML in the repo, editable in the admin panel.
- **Scenarios and exercises:** generated by AI *from* the graph ("Create a B1 role-play that practises present perfect + explaining delays for a software developer"), then **reviewed by a human** for the core library, and generated live for personalised versions.
- Each item is **tagged** with the skill nodes it practises, its CEFR level and difficulty. That's what makes planning possible.

---

## 3. Finding the learner's level

### 3.1 The placement test (onboarding, about 4–6 minutes, feels like a friendly chat)

**Principles:** it should feel like *meeting a coach*, not like an exam. People are scared of tests. It's **adaptive** (gets harder or easier based on answers), so beginners aren't humiliated and advanced users aren't bored.

**Flow:**
1. **Self-assessment (15 s):** "How do you feel about speaking English?" with 5 illustrated options in their *native language*, from "I know a few words" to "I'm comfortable, but want to sound more professional". This sets the **starting difficulty**, not the result.
2. **Warm-up (spoken):** "Hi! What's your name, and where are you from?" Everyone can try this, so there's an early success.
3. **Adaptive spoken tasks (5–7 items),** each chosen based on the previous answer:

| Task type | Measures | Example |
|---|---|---|
| Read aloud | Pronunciation, decoding | "I have been working here for three years." |
| Repeat after audio | Listening + pronunciation + memory | Short → longer sentences |
| Answer a question | Grammar, vocabulary, fluency | "Tell me about a normal day at your job." |
| Describe a picture | Vocabulary range, sentence building | Office scene, busy street |
| Mini role-play | Interaction, functions | "Your colleague asks you to work this weekend. Respond." |
| Opinion (only if doing well) | Complex grammar, argument, B2+ | "Should companies allow remote work? Why?" |
| Listening question | Listening comprehension | Short clip in a different accent, then a question |

4. **Early exit for true beginners:** if the user can't answer the first 2 tasks, the test stops kindly ("Great, we'll start from the very beginning, together") and switches to **native-language guided mode**. No failure screen, ever.

### 3.2 How the answers are scored

Each spoken answer goes through:
- **STT** → transcript + word timings.
- **Pronunciation assessment** → accuracy per phoneme/word, fluency, prosody.
- **LLM rubric scoring** (structured JSON) against CEFR descriptors for: range, accuracy, fluency, interaction, coherence. The rubric is fixed and versioned; the LLM picks a band (A1–C2) per criterion with a short justification.
- **Measurable features:** words per minute, average pause length, % of words in each frequency band, sentence length, number of distinct grammar structures, error rate per 100 words.

### 3.3 Turning scores into a level: Item Response Theory (IRT)

- Every test item has a **difficulty** value (calibrated from data; start with expert estimates).
- The learner has an **ability** value θ (theta) with uncertainty.
- After each answer, update θ with a Bayesian/IRT update; choose the next item whose difficulty is closest to the current θ (maximum information).
- Stop when uncertainty is small enough or after 7 items.
- Map θ → **Speaking Score 0–100** → **CEFR band**, and also produce **sub-scores** (pronunciation, grammar, vocabulary, fluency, listening, interaction).

```ts
// Simplified one-parameter (Rasch) update, run after each item
function updateAbility(theta: number, variance: number, itemDifficulty: number, scoreFraction: number) {
  const p = 1 / (1 + Math.exp(-(theta - itemDifficulty)));       // expected score
  const info = p * (1 - p);                                         // item information
  const newVariance = 1 / (1 / variance + info);
  const newTheta = theta + newVariance * (scoreFraction - p);       // move toward evidence
  return { theta: newTheta, variance: newVariance };
}
```

### 3.4 The result screen (the first "I feel understood" moment)

Not just "You are B1". Instead:

> **"Priya, here's where you are today."**
> 🎯 Speaking Score **48** (B1, "Independent")
> ✅ **You're strong at:** being understood, everyday vocabulary, asking questions.
> 🔧 **We'll work on:** past tenses when telling stories, the "v/w" sound, sounding more confident in meetings.
> 🗓 **Your plan:** in about 12 weeks of 10 min/day, you can reach **B2 (score ~60)**, the level most international employers expect in interviews.
> 🎧 *[Play]* **Hear yourself today.** (We'll play this again in 30 days so you can hear the difference.)

The **"before" recording** is a powerful value tool: on day 30 the app plays both recordings side by side.

### 3.5 The level is never "fixed": continuous assessment

- **Every session** updates skill masteries (Section 4), so the app always knows more.
- **Every 14 days**: a 3-minute **check-in test** (same format, different items) updates the official Speaking Score. The score only changes on check-ins, so it doesn't jump around after one bad day.
- If skills improve fast, the app **promotes** the learner early ("You're ready for B2 material, want to try?"). If they struggle, it gently **steps back** without announcing a "downgrade".
- The learner can always say "too easy" or "too hard" → immediate adjustment plus a mini re-check.

---

## 4. Tracking mastery of each skill

For every skill node, each learner has a **mastery probability** (0–1) and a **memory strength**.

- **Mastery** (do they *know* it?): updated with **Bayesian Knowledge Tracing** (BKT) or an Elo-style rating from every attempt: correct use in free speech counts much more than a correct drill.
- **Memory** (will they *remember* it?): scheduled with **FSRS** (a modern spaced-repetition algorithm), so reviews come right before forgetting.

**Evidence weights** (how much each event changes mastery):

| Evidence | Weight |
|---|---|
| Used correctly, spontaneously, in free conversation | **High** (strongest proof) |
| Used correctly in a role-play where it was targeted | Medium |
| Correct in a controlled drill (repeat / fill-in) | Low |
| Used incorrectly in free speech | Negative, medium |
| Avoided (used a simpler structure where this was natural) | Small negative: avoidance is a sign of insecurity |
| Asked for help / hint on it | Small negative |
| Self-corrected ("I go… I went") | **Positive**: shows emerging mastery, and gets celebrated |

**A skill is "mastered"** when mastery > 0.85 *and* it has been used correctly in free speech on 3 different days. Then it moves to long-term review only.

---

## 5. The Planner: how the app decides what to teach

Planning happens on **three time scales**.

### 5.1 The Journey (90 days): the big path

Built at onboarding, rebuilt every check-in:
1. Start from the **goal** (e.g. "pass a nursing interview in English in March").
2. Collect all **can-do nodes relevant to the goal** (weight > 0.5) plus their prerequisites.
3. Remove what the learner already masters.
4. Order by **prerequisites → goal importance → current weakness**.
5. Group into **weekly themes** ("Week 3: Talking about your experience", "Week 4: Handling difficult questions").
6. Estimate the timeline from their available minutes per day and typical learning speed (calibrated from user data over time).

The learner sees it as a **visual path** with milestones, and can rearrange or add priorities ("My interview moved to next week!" → plan compresses, focusing on the most important skills).

### 5.2 The Week: rhythm and variety

Each week contains:
- **4–5 core sessions** that advance the weekly theme.
- **1 "real-world" mission** (a longer role-play combining the week's skills).
- **1 review session** (spaced repetition of mistakes and phrases).
- **1 free choice** (talk about anything, a favourite topic, or news).
- A **weekly letter from the coach** (Section 9.3).

### 5.3 Today: building a 10-minute session

The session builder scores every candidate item and picks a balanced mix:

```ts
function priority(item, learner, today) {
  return (
      3.0 * goalRelevance(item, learner.goal)        // does it help their real goal?
    + 2.5 * weakness(item, learner.skills)           // low mastery = high need
    + 2.0 * reviewDue(item, learner, today)          // FSRS says "review now"
    + 1.5 * recurringErrorMatch(item, learner)       // targets their own repeated mistakes
    + 1.0 * interestMatch(item, learner.interests)   // topics they enjoy
    + 1.0 * upcomingEvent(item, learner)             // interview on Friday? prioritise
    - 2.0 * recentlySeen(item, learner)              // avoid repetition
    - 3.0 * tooHard(item, learner)                   // predicted success < 60%
    - 1.0 * tooEasy(item, learner)                   // predicted success > 95%
  );
}
```

**The session mix (by time):**
- **~20% review**: old mistakes and phrases due today (builds a feeling of "I know this now").
- **~50% core new learning**: the current weekly theme.
- **~30% stretch**: free conversation slightly above their level.

**The sweet spot:** pick items where the learner's **predicted success is about 70–85%**. That's hard enough to grow, easy enough to feel successful. (Too easy = bored; too hard = gives up.)

**Before each session** the coach says *why*: "Today we'll practise talking about past projects, because that's the #1 question in nursing interviews, and you mixed up 'I worked' and 'I have worked' twice on Tuesday." People commit more when they know why.

---

## 6. How a lesson teaches: the 5P session cycle

Every session follows the same shape so it feels familiar and safe:

### 1. Prepare (1–2 min): give them the tools before asking them to perform
- 2–4 **key phrases** for today, with native-language meaning, audio, and a tap-to-repeat drill.
- One **micro-explanation** (≤ 30 seconds, in their language if needed, with one example), only if a new grammar point is introduced.
- **Example:** "When you talk about experience that continues until now, say *I have worked*, not *I work*: 'I have worked as a nurse for 5 years.'"

### 2. Practise (2 min): controlled, low-pressure
- Repeat, then change one part ("Now say it with *3 years* and *in a hospital*").
- Quick spoken question–answer with a guaranteed-success structure.
- Pronunciation focus on 1 sound from their personal list.

### 3. Perform (4–6 min): real conversation
- A role-play or free conversation where they *need* today's phrases.
- The tutor **doesn't stop them for mistakes** (unless meaning is lost). It uses **recasts**: naturally repeating the correct form in its reply. ("I work here since 2019." → "Oh, you've worked there since 2019? That's a long time!")
- If they freeze: a **hint ladder** (Section 7.3).

### 4. Polish (2 min): feedback that sticks
- **Max 3 fixes**, the ones with the highest value (frequency × importance for their goal × fixable now).
- Each fix: **You said → Better → Why (in their language, one sentence) → Say it now** (they record the better version and get instant scoring).
- **One praise, specific and true:** "You used 'however' correctly twice. That sounds professional."
- **One "upgrade"** for higher levels: "Instead of 'very important', try 'crucial'."

### 5. Prove (later, automatic)
- Fixed mistakes go into spaced review; they come back in future conversations *naturally* (the planner puts situations where the learner needs that structure).
- When the learner uses it correctly by themselves, the app **celebrates the fix**: "Remember 'I have worked'? You just used it perfectly without help. That's 3 days in a row. ✅ Mastered."

### 6.1 Teaching changes by level

| Level | How the tutor talks | Native-language support | Correction style | Typical activities |
|---|---|---|---|---|
| **A0–A1** (beginner) | Very short sentences, slow (0.8×), repeats key words, lots of praise | High: instructions and explanations in L1; translate button always visible | Model the correct sentence and ask them to repeat | Repeat, choose-and-say (2–3 spoken options shown), picture naming, survival phrases |
| **A2** | Short, clear, common words | Medium: explanations in L1, conversation in English | Recasts + 1–2 explicit fixes after | Simple role-plays (introduce yourself, order, ask directions, describe your job) |
| **B1** | Natural but clear, normal speed | Low: L1 only when they ask or are stuck | Recasts during, explicit after; prompts ("Can you say that again with past tense?") | Workplace role-plays, telling stories, explaining problems |
| **B2** | Natural speed, some idioms | Very low | Focus on accuracy *and* sounding natural; register | Meetings, negotiations, interviews, opinions |
| **C1–C2** | Fully natural, fast, varied accents | None | Nuance: tone, persuasion, cultural subtext, conciseness | Presentations, difficult conversations, debate, executive communication |

---

## 7. Real-time adaptation: the tutor reads the room

During a conversation, the voice agent watches **signals** and adjusts *the next reply* immediately.

### 7.1 Signals

| Signal | What it suggests |
|---|---|
| Long silence before answering (> 5–8 s) | Struggling, or thinking hard |
| Very short answers ("yes", "no", "ok") | Low confidence, or doesn't understand |
| Uses native language | Vocabulary gap, or overwhelmed |
| "Sorry?", "Can you repeat?", "I don't understand" | Tutor is too fast or too hard |
| Many errors in a row | Topic too hard |
| Long, fluent, accurate answers | Too easy, so increase challenge |
| Self-corrections | Learning is happening, so give encouragement |
| Laughter, jokes, extra questions | Engaged, so keep this topic going |
| Tapping the hint or translate button often | Needs more scaffolding |
| Frustration words or sighs ("I'm so bad", "ugh") | Emotional support needed **now** |

### 7.2 Adaptation rules (examples)

```
IF misunderstanding ×2 in a row      → slow TTS by 10%, simplify vocabulary one band, rephrase
IF silence > patienceMs              → offer hint ladder step 1
IF native language used              → give the English phrase, ask them to try it, praise the attempt
IF 3 strong answers in a row         → ask a deeper follow-up, use a more advanced structure
IF frustration detected              → stop correcting; normalise ("Everyone finds this hard, you're
                                       doing more than you think"); switch to an easier, fun topic;
                                       later, show them a recent win
IF engagement high on a topic        → stay on it longer, even if the plan said move on
```

These adjustments come from a small **"tutor controller"** in the voice agent that edits the LLM's instructions each turn (`levelOverride`, `speechRate`, `hintMode`, `emotionalMode`), not from the LLM guessing on its own. That makes behaviour predictable and testable.

### 7.3 The hint ladder (never leave someone stuck)

1. **Encourage:** "Take your time."
2. **Rephrase** the question more simply.
3. **Give a starter:** "You could start with: *In my last job, I…*"
4. **Show 2–3 possible replies** on screen to choose from and say.
5. **Say it in your language** → the tutor gives the English → they repeat.

Using hints is **never punished** in front of the user (it only quietly informs mastery).

---

## 8. "In every language": native-language intelligence

Most apps translate the menus and stop there. We go much deeper: the app **understands what it means to learn English *from* your language**.

### 8.1 L1-aware teaching (the biggest quality jump)

Every native language causes *predictable* mistakes. The app has an **L1 Error Library**: patterns per language, with explanations written for speakers of that language.

| Native language | Typical errors in English (examples) |
|---|---|
| Spanish / Portuguese | "I have 25 years" (age), "people is", dropping subjects ("Is raining"), false friends ("actually" ≠ *actualmente*, "pretend" ≠ *pretender*), /ɪ/ vs /iː/ ("ship/sheep"), adding a vowel before s-clusters ("espeak") |
| Hindi / Urdu / Bengali | "I am having a car", "Do one thing…", "What is your good name?", question order ("Where you are going?"), /v/–/w/ merge, "itself/only" for emphasis ("Today itself") |
| Japanese | Articles (a/the), plural –s, /r/–/l/, /θ/ → /s/, adding vowels after consonants ("desuku"), very indirect refusals |
| Korean | Articles, /f/ → /p/, /z/ → /dʒ/, tense consistency, subject dropping |
| Mandarin / Cantonese | Verb tense ("Yesterday I go"), plurals, articles, final consonants dropped, /θ/, /v/ |
| Arabic | /p/ → /b/ ("barking" for "parking"), vowel confusion, "is" dropped ("He teacher"), present continuous overuse |
| Russian / Polish / Ukrainian | Articles, word stress, /w/ → /v/, /θ/ → /s/ or /f/, direct tone that sounds rude in English |
| Turkish | Word order (verb at end), articles, /w/–/v/, "the" with general nouns |
| French / German / Italian | False friends, present perfect vs past simple, word stress, /h/ dropping (French), /θ/ |
| Vietnamese / Thai / Indonesian | Final consonants dropped, plurals and tense not marked, tones carried into English intonation |
| Swahili, Yoruba, Hausa, Amharic… | Built with community teachers over time; LLM-assisted with human review |

**How it's used:**
- The **feedback** explains *why* in L1 terms: "In Portuguese you say *tenho 25 anos* (I have 25 years). In English we use *be*: *I'm 25*."
- The **planner** pre-teaches the most likely problems for their L1 at their level.
- The **pronunciation trainer** focuses on the sounds that are hard *for their language*, and accepts what's fine.
- **Positive transfer**: also tells them what's *easy* for them ("Good news: many English words come from Latin, so you already know 'hospital', 'important', 'possible'…").

### 8.2 Supporting every language: a tiered plan

AI models can write in 100+ languages, but quality differs. So we use tiers and grow over time:

| Tier | Languages (example) | What's included |
|---|---|---|
| **Tier 1 (launch, ~12–15 languages)** | Spanish (LatAm + Spain), Portuguese (BR), Hindi, Arabic, Japanese, Korean, Vietnamese, Turkish, Indonesian, Chinese (Simplified), Russian, French, German, Polish, Thai | Full UI translated and **reviewed by native speakers**; L1 error library reviewed by local English teachers; explanations in L1 voice (TTS); localised scenarios; store listing localised |
| **Tier 2 (months 6–12, ~30 more)** | Bengali, Urdu, Tamil, Telugu, Marathi, Farsi, Ukrainian, Italian, Malay, Filipino/Tagalog, Swahili, Hebrew, Dutch, Romanian, Greek, Czech, Hungarian… | UI machine-translated + community review; L1 errors LLM-generated + spot-checked; L1 TTS where quality is good |
| **Tier 3 (on demand, any language the LLM handles well)** | Long tail | Explanations generated live in L1 by the LLM, with a "simple English" option beside it; UI falls back to the closest language or English |

**Detail that matters:**
- **One user, two languages:** a Hindi speaker who reads English menus fine may still want *explanations* in Hindi. Keep **UI language** and **explanation language** as separate settings.
- **Dialects and variants:** `pt-BR` ≠ `pt-PT`, `es-MX` ≠ `es-ES`, `ar` (Modern Standard) vs Egyptian/Gulf examples, `zh-Hans` vs `zh-Hant`.
- **Scripts and fonts:** use Noto fonts for coverage (Devanagari, Arabic, Thai, CJK, Ethiopic…); test line height and wrapping.
- **Right-to-left:** Arabic, Urdu, Farsi, Hebrew: mirror the layout, but **English example text stays left-to-right** inside RTL screens (handle mixed-direction text carefully).
- **Plurals, numbers, dates:** use ICU message format in i18next (Arabic has 6 plural forms; Russian 3).
- **Translation pipeline:** English source strings in the repo → automatic machine translation with a glossary (so "Speaking Score" and "streak" are translated the same way everywhere) → native-speaker review for Tier 1 → screenshots tested automatically for overflow.

### 8.3 Cultural intelligence (respect builds trust)

- **Scenarios feel local:** a Brazilian learner's role-play colleague might be named Lucas, a Japanese learner's might be Yuki, but practice also includes international colleagues (because that's the real workplace).
- **Workplace norms:** teach the *difference* explicitly. "In Japan, refusing directly can feel rude; in English-speaking workplaces, a polite but clear 'I'm afraid I can't this week' is normal and respected."
- **Sensitive topics:** default scenarios avoid politics, religion, alcohol-focused situations in some markets, and assumptions about family or gender roles. Topics are configurable per market and reviewed locally.
- **Holidays and moments:** Diwali, Eid, Lunar New Year, Carnival, and local exam seasons can trigger themed sessions and greetings.
- **Accents are respected:** the goal is being **clearly understood internationally**, not sounding American or British. The pronunciation score focuses on **intelligibility**. A learner from Lagos or Chennai is never told their English is "wrong" for using valid regional features.

---

## 9. Making every learner feel valued

This is the difference between an app people *use* and an app people *love*. Valued means: **seen, heard, safe, respected, progressing.**

### 9.1 Seen: it remembers me

- The coach remembers personal facts and **brings them up naturally**: "Last week you said your daughter started school. How's she finding it?" (Only facts the user shared in conversation; editable/deletable in "What my coach knows".)
- Sessions are built around **their life**: their job title, their real upcoming events, their interests.
- **Name and voice consistency:** the learner chooses a coach persona (name, voice, personality: calm, energetic, funny, strict). The same coach stays with them, so it feels like a relationship, not a random bot.

### 9.2 Heard: it listens to me

- The learner talks **60–70% of the time**; the tutor asks follow-up questions about *what they said*, not just the next scripted line.
- "I want to practise X" is always possible: free topic requests, "help me prepare for my call at 3 pm" (5-minute emergency prep).
- Feedback on the app itself is **answered** (in-app message → a real reply, then "we built what you asked for" notes in the changelog).

### 9.3 Progressing: it proves I'm improving

- **Before/after recordings** at day 1, 30, 60 and 90.
- **Specific progress messages**, never generic: "Two weeks ago you paused 14 times in this role-play. Today: 5. Your average speaking speed went from 82 to 101 words per minute."
- **"Mistakes you've beaten"** wall: every fixed recurring error becomes a trophy. Seeing 23 beaten mistakes feels very different from "Level 7".
- **Weekly letter from your coach** (in-app + optional email, in their language): what they did, one highlight quote of something they said well, one focus for next week, and an honest, warm note.
- **Real-world wins:** after an interview or presentation, the coach asks "How did it go?" and saves the answer. "You told me on 12 March you got the job. 🎉" (These moments create loyalty and the best testimonials.)
- **Shareable proof:** score certificate and LinkedIn badge (optional).

### 9.4 Safe: it never makes me feel stupid

- **No red error screens, no "Wrong!" sounds, no public leaderboards by default.** Optional friendly challenges only.
- **Correction ratio:** at least one genuine, specific praise for every correction.
- **Confidence-first mode** for anxious learners: corrections only in the end-of-session report, never during the conversation.
- **Normalise mistakes:** "This is one of the most common mistakes for Japanese speakers. It's a sign you're thinking in English."
- **Streak freezes and "rest days"**, no guilt-tripping notifications ("Your coach misses you 😢" style manipulation is not allowed). Reminders are helpful, not shaming.
- **Privacy:** "Your recordings are private. Only you can hear them." Delete anytime.

### 9.5 Respected: fair treatment as a customer

- **Fair regional pricing** (Blueprint Section 4.2) so the product is affordable around the world.
- **No dark patterns:** easy cancellation, trial-ending reminder 2 days before charging, clear prices, refunds handled kindly.
- A **generous free tier** that still teaches something real every day. Many people who can't pay today will pay later or recommend you.
- **Scholarship programme (optional, brand-building):** free Pro for learners who can't afford it (refugees, students in low-income regions), applied for through a simple form. Great for mission and press.

### 9.6 Agency: I'm in control

- Choose correction intensity, coach personality, accent, session length, topics.
- Override the plan anytime ("skip this", "more of this", "I have an interview tomorrow").
- See *why* the app chose today's lesson.

---

## 10. The value timeline: when the learner feels it (and when to ask for money)

| Moment | What they feel | What makes it happen |
|---|---|---|
| **Minute 1** | "I spoke English and it understood me!" | First spoken exchange in onboarding, guaranteed success |
| **Minute 5** | "It knows my level and my goal." | Placement result with personal strengths, weaknesses and plan |
| **Minute 8** | "That correction actually clicked." | First Polish step: L1 explanation + re-try with improved score |
| **→ Paywall (with free option)** | "This could really help me." | Shown *after* the value moments, using their own results and plan |
| **Day 1 end** | "I want to come back tomorrow." | Report + tomorrow's preview based on today's mistakes |
| **Day 3–7** | "I'm already less nervous." | Confidence rating trend, first beaten mistake |
| **Day 14** | "My score went up." | First check-in test with score change and explanation |
| **Day 30** | "Listen to the difference!" | Before/after recording comparison, the strongest renewal and sharing moment |
| **Day 60–90** | "I did it." | Real-world outcome (interview, presentation), certificate, coach letter |

**Why they pay:** not because the AI is impressive, but because by the end of the trial they have **evidence** of improvement and a **plan** they believe in, made for *them*.

---

## 11. Prompt design for the teaching brain

### 11.1 Live tutor system prompt (template, filled per turn by the tutor controller)

```text
You are {coachName}, a warm, patient English speaking coach. Personality: {coachPersonality}.

LEARNER
- Name: {name}. Native language: {nativeLanguage}. Level: {cefr} (score {score}).
- Goal: {goal} — {goalDetail}. Job: {profession}. Interests: {interests}.
- Remember: {topMemories}
- Current focus skills: {focusSkills}
- Recurring errors to watch (recast them naturally, do not lecture): {recurringErrors}

SESSION
- Stage: {stage: prepare|practise|perform}. Scenario: {scenario}. Your role: {role}.
- Success criteria: {successCriteria}
- Target phrases the learner should use: {targetPhrases}

HOW TO SPEAK (from the controller, follow exactly)
- Language level: {speechLevel}. Max {maxWords} words per reply. Speed note: {speechRate}.
- Native-language support: {supportLanguageLevel} (0 = never; 3 = explain in {nativeLanguage} when stuck).
- Hint mode: {hintMode}. Emotional mode: {emotionalMode}.

RULES
- The learner should speak most of the time. End most replies with a question or prompt.
- Do not interrupt to correct unless meaning is lost. Use natural recasts instead.
- Be specific and genuine when praising. Never mock, never compare to others.
- Respect their accent; correct pronunciation only when it affects understanding.
- Stay in English practice. Politely redirect other requests into a speaking exercise.
- Never ask for or repeat sensitive personal data. Follow safety policy.
```

### 11.2 Feedback generation prompt (after the session, stronger model, JSON output)

Inputs: transcript with timings, pronunciation results, learner model, L1 error library entries for their language, focus skills.
Output: the feedback JSON (Blueprint Section 5.4) **plus**:
- `skillEvidence[]`: which skill nodes were used correctly/incorrectly/avoided (feeds mastery updates),
- `newMemories[]`: personal facts worth remembering (with importance score),
- `wins[]`: things to celebrate later,
- `explanationsL1[]`: explanations in the learner's language, checked against the glossary.

### 11.3 Guarding quality

- Feedback is **checked by a second pass** ("Is each correction actually correct and natural English? Is the 'better' version appropriate for this level?"). Drop any fix that fails.
- Never correct things that are acceptable variants (UK/US spelling, regional usage).
- When STT confidence for a word is low, **don't treat it as a mistake**.

---

## 12. Data model additions (on top of the Blueprint)

```
skill_nodes(id, type, cefr, title_i18n jsonb, description_i18n jsonb, goal_weights jsonb, version)
skill_edges(from_id, to_id, kind[prerequisite|supports])
items(id, kind[drill|roleplay|question|listening|picture|readaloud], cefr, difficulty, discrimination,
      skills[] , content jsonb, l1_variants jsonb, reviewed bool, version)
learner_skills(user_id, skill_id, mastery, uncertainty, fsrs_state jsonb, due_at, mastered_at)
attempts(id, user_id, session_id, item_id, skill_id, evidence_type, correct, weight, created_at)
ability_estimates(user_id, kind[placement|checkin|continuous], theta, variance, created_at)
journeys(user_id, goal, target_date, plan jsonb, version, created_at)        -- 90-day path
weekly_plans(user_id, week_start, theme, sessions jsonb)
l1_error_patterns(id, l1, pattern_key, skill_id, description_i18n jsonb, examples jsonb, reviewed bool)
wins(id, user_id, kind, text, created_at, celebrated_at)
recordings_milestones(user_id, day_mark[0|30|60|90], recording_url, prompt_id)
confidence_ratings(user_id, session_id, rating, created_at)
coach_letters(user_id, week_start, content_l1, content_en, sent_at)
```

---

## 13. Edge cases in teaching

| Case | Handling |
|---|---|
| Absolute beginner (zero English) | Native-language guided mode: pictures, listen-and-repeat, survival phrases, choose-and-say. Conversation starts with 2-word answers. |
| User reads fine but can't speak ("school English") | Placement detects gap between vocabulary and fluency → plan focuses on speaking speed and confidence, not grammar. |
| User overestimates their level | Adaptive test corrects it gently; show strengths first. |
| User underestimates their level | Test moves them up quickly; tell them: "You're better than you think." |
| Inconsistent performance (tired, noisy room) | Check-ins use median of evidence; one bad session doesn't lower the score. |
| User games the placement (answers badly to get easy content) | Fast promotion when performance is consistently high. |
| Strong grammar, weak pronunciation (or opposite) | Skills are tracked separately; plan balances per skill, not one "level". |
| Learner stuck on one skill for weeks | Planner changes teaching method (different explanation, more examples, a minimal-pair game, a visual mouth diagram), lowers pressure, and celebrates partial progress. |
| Learner's goal changes ("I got the job! Now I need meetings.") | Rebuild journey; keep all mastered skills; celebrate the outcome. |
| Learner's native language isn't in Tier 1/2 | Tier 3 live explanations + "simple English" mode; invite them to help review (community contributor badge). |
| Multilingual learner (e.g. speaks Hindi + Tamil + some French) | Ask which language they think in most; use that for explanations; note positive transfer. |
| Learner prefers no native language at all | Respect it: supportLanguageLevel = 0. |
| Long break (30+ days away) | Welcome back warmly, no guilt; quick 2-minute re-check; restart with review of what they knew. |
| Emotional disclosure in conversation (stress, job loss) | Respond with empathy first, adapt the session (e.g. interview practice becomes a confidence session), offer resources if serious. |
| Learner corrects the tutor (and is right) | Thank them, accept it, log for review. Builds respect. |
| Exam learners (IELTS/TOEFL) | Exam mode uses official band descriptors for scoring and timed tasks; clearly say the score is an estimate, not an official result. |

---

## 14. Build steps for Claude Code (learning engine)

Add these after Phase 1 of the Blueprint build plan (they replace and expand Phase 2).

1. Create `packages/learning-engine` (pure TypeScript, no I/O) with types from Section 1 and unit tests (Vitest).
2. Skill graph: JSON schema + a seed graph of ~150 nodes for goal `work/interview` A2–B2 (expand later) + validator (no cycles, all prerequisites exist).
3. IRT placement: item selection, ability update, stopping rule, θ → score → CEFR mapping. Unit tests with simulated learners.
4. Rubric scorer: LLM prompt + zod schema for CEFR criteria; combine with pronunciation and fluency features.
5. Mastery tracking: evidence weights (Section 4), BKT/Elo update, FSRS scheduling (use the open-source `ts-fsrs` library).
6. Planner: journey builder (5.1), weekly plan (5.2), session builder with the priority function (5.3). Tests: "a nurse with interview in 10 days gets interview skills first".
7. Tutor controller in the voice agent: signals → adaptation rules (Section 7), hint ladder, prompt template (11.1).
8. Feedback pipeline (11.2) with second-pass checking; writes attempts, mistakes, memories, wins.
9. L1 error library: data format + first 5 languages (pt-BR, es, hi, ja, ar) reviewed by teachers; feedback uses it.
10. Localisation: i18next with ICU, separate UI and explanation language settings, RTL screens, Noto fonts, translation pipeline with glossary.
11. "Feel valued" features: coach persona choice, "What my coach knows" screen, before/after recordings, beaten-mistakes wall, weekly coach letter, confidence rating, real-world win check-ins.
12. Check-in test every 14 days + promotion/step-back logic.
13. Analytics for learning value: mastery gained per week, score change at day 14/30, confidence trend, fixed-error count. These are your proof that the product works (for users, investors and B2B buyers).

---

## 15. How we know it's working

| Question | Metric | Target |
|---|---|---|
| Does it understand them? | % rating "the lessons fit me" ≥ 4/5 (in-app survey) | > 80% |
| Are they improving? | Avg Speaking Score change by day 30 among active learners | +5 points or more |
| | Recurring errors fixed per learner per month | 4+ |
| Do they feel more confident? | Confidence rating trend after 4 weeks | Rising for > 70% |
| Do they feel valued? | NPS (Net Promoter Score) | > 50 |
| Is it worth paying for? | Trial → paid, annual renewal | > 15% / > 40% |

**The final test:** a learner should be able to say, in their own words and their own language: *"This app knows me, it made me better, and I can prove it."*
