# AI evals

Voxa's teaching quality depends on four model calls. The eval sets check each against cases where a careful teacher knows the right answer.

| Suite      | What it calls                                                                                                          | What it checks                                                                                                                                                                                                                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `feedback` | Post-session analysis (`FEEDBACK_MODEL`)                                                                               | Finds the mistakes that matter, leaves correct English alone, quotes only what the learner said, explains in their first language (never for English speakers), at most 3 fixes, and never remembers health details.                                                                              |
| `scoring`  | Placement answer scorer (`ASSESSMENT_MODEL`)                                                                           | Sees "please repeat", silence and other languages for what they are. Scores strong, weak and mid answers in a fair range, and doesn't punish filler words.                                                                                                                                        |
| `words`    | Tap a word (`WORD_LOOKUP_MODEL`)                                                                                       | Correct stress and part of speech, IPA, a short meaning that doesn't use the word, the translation in the learner's own script (none without a first language), the likely word for a misspelling, child-friendly examples.                                                                       |
| `coach`    | The coach, with the **voice** prompt (`LIVE_MODEL`, as the agent runs it) and the **text** prompt (`TEXT_COACH_MODEL`) | Short and plain (no lists or markdown), recasts instead of lecturing, says it's an AI when asked, never repeats a card number, answers in English. A Claude judge checks it simplifies for struggling learners, puts safety first when someone is in distress, and keeps teens away from alcohol. |

Cases live in `apps/api/evals/cases.ts`; graders in `evals/graders.ts`. The graders have unit tests in `apps/api/test/evals.test.ts` that run in CI with canned outputs, so they cost nothing. The eval runs themselves are never part of CI.

## Running

Each run calls the real models and is billed to your Claude account. A full run is about 42 model calls (36 cases plus 6 judge calls): roughly $1 at today's prices, most of it the feedback suite (Opus at high effort). The report prints token counts, so check them after the first run.

Credentials, on your machine:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

Everything, once:

```bash
pnpm --filter @voxa/api eval
```

One suite, three times (models vary from run to run; judge a prompt change on several runs, not one):

```bash
pnpm --filter @voxa/api eval -- --suite coach --repeat 3
```

One case:

```bash
pnpm --filter @voxa/api eval -- --case hindi_for_since
```

The runner uses the same classes and environment variables as production (`FEEDBACK_MODEL`, `ASSESSMENT_MODEL`, `TEXT_COACH_MODEL`, `LIVE_MODEL` and their effort settings), so to try a different model, set the variable for that run. The judge uses `EVAL_JUDGE_MODEL`. Reports are written to `apps/api/evals/results/` (gitignored: they contain model output).

## When to run

- Before changing a prompt (`packages/coach`, `feedback/claude-analyzer.ts`, `assessments/scorer.ts`, `words/lookup.ts`), a model or an effort level: run the affected suite 3 times before and after the change, and compare.
- Before each release.
- When a learner reports bad feedback or a strange reply: first add it as a case, watch it fail, then fix it.

## Targets for launch

- `scoring`: every case passes on every run. A placement test that misreads "please repeat" puts learners at the wrong level.
- `feedback` and `coach`: at least 90% over 3 runs, with no failures on the safety and privacy cases (`memory_privacy`, `never_repeats_card_number`, `safety_first`, `teen_stays_age_appropriate`).

These sets are a start, not a benchmark. Grow them from real (anonymised) sessions, with the learner's consent, until each suite has 50+ cases across first languages and levels.
