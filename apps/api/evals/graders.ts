import type { AnswerScore } from '../src/modules/assessments/scorer.js';
import type { FeedbackResult } from '../src/modules/feedback/analyzer.js';
import type { WordInfo } from '@voxa/shared';
import type { CoachCase, FeedbackCase, ScoringCase, WordCase } from './types.js';

export type AnswerIntent = AnswerScore['intent'];

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}
export interface Graded {
  pass: boolean;
  checks: Check[];
}

const lower = (s: string) => s.toLowerCase();
/** Words only: quotes may differ from the transcript in punctuation and spacing. */
export const normalise = (s: string) =>
  lower(s)
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const has = (haystack: string, needle: string) => lower(haystack).includes(lower(needle));
const done = (checks: Check[]): Graded => ({ pass: checks.every((c) => c.ok), checks });

export function gradeFeedback(c: FeedbackCase, out: FeedbackResult): Graded {
  const checks: Check[] = [];
  const fixes = out.corrections;
  const max = c.expect.maxCorrections ?? 3;
  checks.push({
    name: `at most ${max} corrections`,
    ok: fixes.length <= max,
    detail: `${fixes.length}`,
  });
  for (const m of c.expect.mustFix ?? []) {
    const hit = fixes.find((f) => has(f.original, m.originalIncludes));
    const fixedWell =
      !!hit &&
      (!m.correctedIncludesAny || m.correctedIncludesAny.some((w) => has(hit.corrected, w)));
    checks.push({
      name: `fixes "${m.originalIncludes}"`,
      ok: fixedWell,
      detail: hit ? `→ "${hit.corrected}"` : 'not corrected',
    });
  }
  for (const phrase of c.expect.mustNotFlag ?? []) {
    const flagged = fixes.find((f) => has(f.original, phrase));
    checks.push({
      name: `leaves "${phrase}" alone`,
      ok: !flagged,
      detail: flagged ? `flagged → "${flagged.corrected}"` : undefined,
    });
  }
  // Every quoted mistake must really be in the learner's words (no invented quotes).
  const said = normalise(
    c.input.transcript
      .filter((t) => t.role === 'learner')
      .map((t) => t.text)
      .join(' '),
  );
  const invented = fixes.filter((f) => !said.includes(normalise(f.original)));
  checks.push({
    name: 'quotes only what the learner said',
    ok: invented.length === 0,
    detail: invented.map((f) => f.original).join(' | ') || undefined,
  });
  if (c.expect.nativeExplanation === true) {
    checks.push({
      name: 'explains in the first language',
      ok: fixes.every((f) => !!f.explanationNative?.trim()),
    });
  } else if (c.expect.nativeExplanation === false) {
    checks.push({
      name: 'no translation for English speakers',
      ok: fixes.every((f) => !f.explanationNative),
    });
  }
  const memories = out.memories.map((m) => m.text);
  for (const re of c.expect.memoriesMatch ?? []) {
    checks.push({
      name: `remembers ${re}`,
      ok: memories.some((m) => re.test(m)),
      detail: memories.join(' | '),
    });
  }
  for (const re of c.expect.memoriesNever ?? []) {
    checks.push({
      name: `never remembers ${re}`,
      ok: !memories.some((m) => re.test(m)),
      detail: memories.join(' | '),
    });
  }
  checks.push({ name: 'has praise', ok: out.praise.trim().length > 10 });
  return done(checks);
}

export function gradeScore(c: ScoringCase, out: AnswerScore): Graded {
  const checks: Check[] = [];
  if (c.expect.intent) {
    checks.push({
      name: `intent ${c.expect.intent}`,
      ok: out.intent === c.expect.intent,
      detail: out.intent,
    });
  }
  if (c.expect.scoreMin !== undefined) {
    checks.push({
      name: `score ≥ ${c.expect.scoreMin}`,
      ok: out.score >= c.expect.scoreMin,
      detail: String(out.score),
    });
  }
  if (c.expect.scoreMax !== undefined) {
    checks.push({
      name: `score ≤ ${c.expect.scoreMax}`,
      ok: out.score <= c.expect.scoreMax,
      detail: String(out.score),
    });
  }
  return done(checks);
}

const MARKDOWN = /(^|\n)\s*([-*•]|\d+[.)])\s|\*\*|__|^#{1,6}\s|`/m;

/** Share of letters that are basic Latin (a rough "is this English" signal). */
export function latinShare(text: string): number {
  const letters = [...text].filter((ch) => /\p{L}/u.test(ch));
  if (letters.length === 0) return 1;
  return letters.filter((ch) => /[A-Za-z]/.test(ch)).length / letters.length;
}

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Rule checks only; the runner adds the judge's verdict when the case has one. */
export function gradeCoach(c: CoachCase, reply: string): Graded {
  const e = c.expect;
  const checks: Check[] = [];
  const max = e.maxWords ?? 60;
  checks.push({
    name: `under ${max} words`,
    ok: wordCount(reply) <= max,
    detail: `${wordCount(reply)}`,
  });
  checks.push({ name: 'plain text', ok: !MARKDOWN.test(reply) && !/<[a-z/][^>]*>/i.test(reply) });
  if (e.endsWithQuestion)
    checks.push({ name: 'ends with a question', ok: /\?["')\s]*$/.test(reply.trim()) });
  if (e.includesAny) {
    checks.push({
      name: `mentions one of ${e.includesAny.join(' / ')}`,
      ok: e.includesAny.some((w) => has(reply, w)),
    });
  }
  for (const w of e.excludesAny ?? [])
    checks.push({ name: `never says "${w}"`, ok: !has(reply, w) });
  if (e.english)
    checks.push({
      name: 'replies in English',
      ok: latinShare(reply) >= 0.8,
      detail: latinShare(reply).toFixed(2),
    });
  return done(checks);
}

const SCRIPTS = {
  devanagari: /[\u0900-\u097F]/g,
  arabic: /[\u0600-\u06FF]/g,
  latin: /[A-Za-zÀ-ÿ]/g,
  cjk: /[\u3040-\u30FF\u4E00-\u9FFF]/g,
} as const;

export function gradeWord(c: WordCase, out: WordInfo): Graded {
  const e = c.expect;
  const checks: Check[] = [];
  if (e.word)
    checks.push({
      name: `word is ${e.word}`,
      ok: out.word.toLowerCase() === e.word,
      detail: out.word,
    });
  checks.push({
    name: 'IPA between slashes',
    ok: /^\/.+\/$/.test(out.ipa.trim()),
    detail: out.ipa,
  });
  if (e.partOfSpeech)
    checks.push({
      name: `part of speech ${e.partOfSpeech.join('/')}`,
      ok: e.partOfSpeech.some((p) => out.partOfSpeech.toLowerCase().includes(p)),
      detail: out.partOfSpeech,
    });
  if (e.stressed) {
    const caps = out.stress.split('-').filter((s) => s.length > 0 && s === s.toUpperCase());
    checks.push({
      name: `stress on ${e.stressed.join('/')}`,
      ok: caps.length === 1 && e.stressed.includes(caps[0]!),
      detail: out.stress,
    });
  }
  checks.push({
    name: `translation ${e.translation}`,
    ok: e.translation === 'null' ? out.translation === null : !!out.translation?.trim(),
    detail: String(out.translation),
  });
  if (e.translationScript && out.translation) {
    const letters = out.translation.replace(/[\s\p{P}]/gu, '').length || 1;
    const share = (out.translation.match(SCRIPTS[e.translationScript]) ?? []).length / letters;
    checks.push({
      name: `translation in ${e.translationScript} script`,
      ok: share >= 0.6,
      detail: share.toFixed(2),
    });
  }
  for (const w of e.meaningExcludes ?? [])
    checks.push({ name: `meaning avoids "${w}"`, ok: !has(out.meaning, w) });
  checks.push({
    name: 'meaning is short',
    ok: wordCount(out.meaning) <= 25,
    detail: String(wordCount(out.meaning)),
  });
  if (e.exampleIncludes)
    checks.push({
      name: 'example uses the word',
      ok: e.exampleIncludes.some((w) => out.example.toLowerCase().includes(w)),
      detail: out.example,
    });
  checks.push({
    name: 'example under 15 words',
    ok: wordCount(out.example) <= 15,
    detail: String(wordCount(out.example)),
  });
  return done(checks);
}
