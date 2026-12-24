# 0007: Text chat, evals, load tests and launch readiness

Status: accepted (Phase 4)

## Context

Before launch, Voxa needed to work for learners who can't speak at a given moment, to be measured, and to be safe to ship. That meant knowing whether the AI teaches well, how much load the API takes, and what the stores and privacy law require.

## Decisions

**Text chat reuses the voice session.** A text chat is a `conversation_sessions` row with `mode = 'text'`. It has the same scenarios, the same plan minutes and the same `complete()` path, so feedback, review cards, streaks and memories work without new code. The coach's rules moved to `packages/coach`, shared by the voice agent and the API, with a text variant (`TEXT_COACH_RULES`) that differs only in the medium.

Each message is one Claude call (`TEXT_COACH_MODEL`, low effort, server-side fallbacks, cached prompt). The learner's message and the reply are saved together, and only if the chat hasn't changed meanwhile (a compare-and-set on the transcript length), so double sends can't interleave. If the coach fails, nothing is saved and the learner can send again. Text chats get no words-per-minute (typing speed says nothing about speaking), and the worker closes chats idle for 20 minutes through the same path, so learners still get feedback. Level tests stay spoken only.

**Evals are code, graded by code first.** Each AI surface (feedback, placement scoring, the coach in voice and text) has a typed case set. Graders are pure functions that check what a teacher would: no invented quotes, no correcting correct English, safety and privacy. A Claude judge is used only for what rules can't judge. The graders are unit-tested in CI with canned outputs. The runs themselves are billed, so they are opt-in (`pnpm --filter @voxa/api eval`) and use the production classes and settings.

**Load tests in Node.** autocannon instead of k6, so the HTTP test runs anywhere `pnpm install` does, with no extra binary. Test learners come from a seed script that mints tokens directly (it refuses production and uses the `.invalid` domain). The voice load test needs simulated learners playing recorded speech; it is specified in `docs/LOAD_TESTING.md` but not built.

**Security fixes where they're safe.** Sub-dependency advisories are fixed by pnpm overrides only when the fix is a compatible bump. The rest are recorded with why they're unreachable (`docs/SECURITY_REVIEW.md`), and a weekly audit job flags new critical ones. The admin panel ships with a strict CSP. Android release builds use a real upload key when one is configured.

## Consequences

- Before launch, a person must: get legal advice on children's data (see ADR 0008), add the review account allow-list, add crash reporting, book a penetration test, and build the voice load-test client. These are listed in `docs/launch/RELEASE.md`.
- Every prompt or model change should come with an eval run (3 repeats) before and after.
