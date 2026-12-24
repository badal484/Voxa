# 0010: Streak freezes, coach choice and word lookups

Status: accepted

## Context

The designs include moments around the core conversation: saving a streak, coming back after a break, finishing a session, buying or cancelling a plan, choosing a coach, and looking up a word. Each had to be built so it gives real value and can be kept honest.

## Decision

**Streak freezes are automatic and counted on the server.** When the learner opens Today or Progress, missed days that end yesterday are frozen if they fit the month's allowance (`STREAK_FREEZES_PER_MONTH`: 1 on Free, 2 on Pro and Premium) and the streak before them was at least `MIN_STREAK_TO_FREEZE` days. Frozen days (`streak_freezes`) bridge a streak but don't add to it. The plan carries a one-off `event` (`frozen` or `lost`) with a stable id; the app shows each event once. Reminder journeys use the same rule, so a learner is never told a streak was lost when a freeze kept it.

**Cancelling is never hidden.** Manage subscription shows the plan and its real dates, asks an optional reason (`cancel_feedback`, shown in the admin dashboard), then opens the store's own subscription page, where cancelling happens. A payment problem gets its own screen with the store's payment page and the date access runs to. Things the stores don't let us do (pausing, our own billing) are not offered.

**The coach is a profile choice, not a different product.** `COACH_PROFILES` gives each coach a name, manner and accent. The agent context carries the coach; the session brief names the coach and its manner; the first-chat scenario and the placement opening use the coach's name; each coach can have its own Cartesia voice (`CARTESIA_VOICE_ID_<COACH>`, falling back to `CARTESIA_VOICE_ID`). App copy that names the coach reads the chosen name at render time. Memory, notebook and progress don't change when the coach does.

**Word lookups are cached and shared.** `POST /v1/words/lookup` asks Claude for a structured explanation (`wordInfoSchema`) only the first time a word is looked up for a first language and age mode; `word_lookups` holds no personal data and is shared by all learners. Only new words count towards the 60-an-hour limit. Saved words become `vocabulary` notebook cards and are reviewed like fixes.

## Consequences

- New prompt and a coach-brief change: the `words` and `coach` eval suites must be run (3 times) before release.
- Hearing a coach's voice before choosing, and "Say it" for a word, need audio samples or on-device speech; not built yet.
