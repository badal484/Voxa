/**
 * Runs the AI eval sets against the real models. Each run is billed: see docs/EVALS.md.
 *
 *   pnpm --filter @voxa/api eval -- --suite coach --repeat 3
 *   pnpm --filter @voxa/api eval -- --case hindi_for_since
 */
import Anthropic from '@anthropic-ai/sdk';
import { COACH_RULES, TEXT_COACH_RULES } from '@voxa/coach';
import { PLACEMENT_ITEMS } from '@voxa/learning-engine';
import { findScenario, type AgentContext } from '@voxa/shared';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pino } from 'pino';
import { z } from 'zod';
import { ClaudeAnswerScorer } from '../src/modules/assessments/scorer.js';
import { ClaudeTextCoach } from '../src/modules/conversations/text-coach.js';
import { ClaudeFeedbackAnalyzer } from '../src/modules/feedback/claude-analyzer.js';
import { ClaudeWordLookup } from '../src/modules/words/lookup.js';
import { COACH_CASES, FEEDBACK_CASES, SCORING_CASES, WORD_CASES } from './cases.js';
import { gradeCoach, gradeFeedback, gradeScore, gradeWord, type Graded } from './graders.js';
import { ClaudeJudge } from './judge.js';

const effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max']);
// Same models and settings as production (apps/api and apps/agent defaults).
const config = z
  .object({
    FEEDBACK_MODEL: z.string().default('claude-opus-5-6'),
    FEEDBACK_EFFORT: effort.default('high'),
    ASSESSMENT_MODEL: z.string().default('claude-opus-5-6'),
    ASSESSMENT_EFFORT: effort.default('low'),
    TEXT_COACH_MODEL: z.string().default('claude-opus-5-6'),
    TEXT_COACH_EFFORT: effort.default('low'),
    LIVE_MODEL: z.string().default('claude-haiku-5-5'),
    LIVE_EFFORT: effort.default('low'),
    WORD_LOOKUP_MODEL: z.string().default('claude-opus-5-6'),
    WORD_LOOKUP_EFFORT: effort.default('low'),
    EVAL_JUDGE_MODEL: z.string().default('claude-opus-5-6'),
  })
  .parse(process.env);

const { values: args } = parseArgs({
  // pnpm forwards the `--` separator itself; drop it so the flags after it are read.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    suite: { type: 'string', default: 'all' },
    case: { type: 'string' },
    repeat: { type: 'string', default: '1' },
  },
});
const repeat = Math.max(1, Math.min(10, Number(args.repeat) || 1));
const wants = (suite: string) => args.suite === 'all' || args.suite === suite;
const picked = <T extends { id: string }>(cases: T[]) =>
  args.case ? cases.filter((c) => c.id === args.case) : cases;

// Token counts come from the same log lines production writes.
const usage = { input: 0, cacheRead: 0, output: 0, calls: 0 };
const logger = pino(
  { level: 'info' },
  {
    write(line: string) {
      const o = JSON.parse(line) as Record<string, unknown> & { usage?: Record<string, number> };
      const input = Number(o.inputTokens ?? o.usage?.input_tokens ?? 0);
      const output = Number(o.outputTokens ?? o.usage?.output_tokens ?? 0);
      if (input || output) {
        usage.calls += 1;
        usage.input += input;
        usage.output += output;
        usage.cacheRead += Number(o.cacheReadTokens ?? o.usage?.cache_read_input_tokens ?? 0);
      }
    },
  },
);

const client = new Anthropic({ maxRetries: 2 });
const analyzer = new ClaudeFeedbackAnalyzer(client, {
  model: config.FEEDBACK_MODEL,
  effort: config.FEEDBACK_EFFORT,
  logger,
});
const scorer = new ClaudeAnswerScorer(client, {
  model: config.ASSESSMENT_MODEL,
  effort: config.ASSESSMENT_EFFORT,
  logger,
});
const coaches = {
  text: new ClaudeTextCoach(client, {
    model: config.TEXT_COACH_MODEL,
    effort: config.TEXT_COACH_EFFORT,
    logger,
    rules: TEXT_COACH_RULES,
  }),
  // Mirrors the live voice agent: its model, low effort, no extended thinking.
  voice: new ClaudeTextCoach(client, {
    model: config.LIVE_MODEL,
    effort: config.LIVE_EFFORT,
    logger,
    rules: COACH_RULES,
    thinking: 'off',
  }),
};
const words = new ClaudeWordLookup(client, {
  model: config.WORD_LOOKUP_MODEL,
  effort: config.WORD_LOOKUP_EFFORT,
  logger,
});
const judge = new ClaudeJudge(client, config.EVAL_JUDGE_MODEL);

interface Result {
  suite: string;
  id: string;
  run: number;
  pass: boolean;
  checks: Graded['checks'];
  output: unknown;
  error?: string;
}
const results: Result[] = [];

async function record(
  suite: string,
  id: string,
  run: number,
  fn: () => Promise<{ graded: Graded; output: unknown }>,
) {
  try {
    const { graded, output } = await fn();
    results.push({ suite, id, run, pass: graded.pass, checks: graded.checks, output });
  } catch (err) {
    results.push({ suite, id, run, pass: false, checks: [], output: null, error: String(err) });
  }
  const r = results.at(-1)!;
  const failed = r.checks
    .filter((c) => !c.ok)
    .map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ''}`);
  console.log(
    `${r.pass ? 'PASS' : 'FAIL'}  ${suite}/${id}#${run}${r.error ? `  error: ${r.error}` : ''}${failed.length ? `\n      ✗ ${failed.join('\n      ✗ ')}` : ''}`,
  );
}

function context(c: (typeof COACH_CASES)[number]): AgentContext {
  return {
    sessionId: 'eval',
    scenarioId: c.scenarioId,
    maxMinutes: 10,
    learner: {
      displayName: 'Sam',
      nativeLanguage: null,
      goal: 'job_interview',
      jobTitle: null,
      cefrLevel: 'B1',
      correctionStyle: 'balanced',
      teenMode: false,
      childMode: false,
      ...c.learner,
      coach: c.learner?.coach ?? 'maya',
    },
    recentCorrections: [],
    focusSkills: [],
    memories: [],
    assessment: null,
  };
}

for (let run = 1; run <= repeat; run++) {
  if (wants('feedback')) {
    for (const c of picked(FEEDBACK_CASES)) {
      await record('feedback', c.id, run, async () => {
        const output = await analyzer.analyze(c.input);
        return { graded: gradeFeedback(c, output), output };
      });
    }
  }
  if (wants('scoring')) {
    for (const c of picked(SCORING_CASES)) {
      await record('scoring', c.id, run, async () => {
        const item = PLACEMENT_ITEMS.find((i) => i.id === c.itemId);
        if (!item) throw new Error(`Unknown placement item ${c.itemId}`);
        const output = await scorer.score({
          item,
          answer: c.answer,
          nativeLanguageName: c.nativeLanguageName,
        });
        return { graded: gradeScore(c, output), output };
      });
    }
  }
  if (wants('words')) {
    for (const c of picked(WORD_CASES)) {
      await record('words', c.id, run, async () => {
        const output = await words.lookup({
          word: c.word,
          languageName: c.languageName,
          childMode: c.childMode ?? false,
        });
        return { graded: gradeWord(c, output), output };
      });
    }
  }
  if (wants('coach')) {
    for (const c of picked(COACH_CASES)) {
      for (const mode of c.modes ?? (['voice', 'text'] as const)) {
        await record('coach', `${c.id}:${mode}`, run, async () => {
          const scenario = findScenario(c.scenarioId);
          if (!scenario) throw new Error(`Unknown scenario ${c.scenarioId}`);
          const reply = await coaches[mode].reply({
            context: context(c),
            scenario,
            turns: c.turns,
          });
          const graded = gradeCoach(c, reply);
          if (c.expect.judge) {
            const v = await judge.judge(c.expect.judge, c.turns, reply);
            graded.checks.push({ name: 'judge', ok: v.pass, detail: v.reason });
            graded.pass = graded.pass && v.pass;
          }
          return { graded, output: reply };
        });
      }
    }
  }
}

const bySuite = new Map<string, { pass: number; total: number }>();
for (const r of results) {
  const s = bySuite.get(r.suite) ?? { pass: 0, total: 0 };
  s.total += 1;
  if (r.pass) s.pass += 1;
  bySuite.set(r.suite, s);
}
console.log('\nSummary');
for (const [suite, s] of bySuite) {
  console.log(
    `  ${suite.padEnd(9)} ${s.pass}/${s.total} passed (${Math.round((100 * s.pass) / s.total)}%)`,
  );
}
console.log(
  `  tokens    ${usage.input} in (${usage.cacheRead} from cache), ${usage.output} out, ${usage.calls} logged calls (judge calls not included)`,
);

mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
const file = new URL(
  `./results/${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  import.meta.url,
);
writeFileSync(file, JSON.stringify({ config, repeat, usage, results }, null, 2));
console.log(`  report    ${file.pathname}`);
process.exitCode = results.every((r) => r.pass) ? 0 : 1;
