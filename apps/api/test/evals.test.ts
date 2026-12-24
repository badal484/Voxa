import { PLACEMENT_ITEMS } from '@voxa/learning-engine';
import { findScenario } from '@voxa/shared';
import { describe, expect, it } from 'vitest';
import { COACH_CASES, FEEDBACK_CASES, SCORING_CASES, WORD_CASES } from '../evals/cases.js';
import { gradeCoach, gradeFeedback, gradeScore, gradeWord, latinShare } from '../evals/graders.js';
import type { FeedbackResult } from '../src/modules/feedback/analyzer.js';

const fix = (original: string, corrected: string, native: string | null = 'व्याख्या') => ({
  category: 'grammar' as const,
  original,
  corrected,
  explanation: 'Use for with a length of time.',
  explanationNative: native,
  skillId: null,
});
const result = (over: Partial<FeedbackResult> = {}): FeedbackResult => ({
  praise: 'You explained your job clearly and confidently.',
  corrections: [],
  skillEvidence: [],
  memories: [],
  ...over,
});

describe('eval sets', () => {
  it('have unique ids and point at real items and scenarios', () => {
    for (const set of [FEEDBACK_CASES, SCORING_CASES, COACH_CASES]) {
      const ids = set.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const c of SCORING_CASES)
      expect(PLACEMENT_ITEMS.some((i) => i.id === c.itemId)).toBe(true);
    for (const c of COACH_CASES) expect(findScenario(c.scenarioId)).toBeTruthy();
  });
});

describe('feedback grader', () => {
  const c = FEEDBACK_CASES.find((x) => x.id === 'hindi_for_since')!;

  it('passes a good analysis', () => {
    const g = gradeFeedback(
      c,
      result({
        corrections: [
          fix(
            'working as software tester since three years',
            "I've been working as a software tester for three years",
          ),
        ],
        memories: [{ text: 'Works as a software tester in Pune', kind: 'work' }],
      }),
    );
    expect(g.checks.filter((x) => !x.ok)).toEqual([]);
  });

  it('fails a missed mistake, an invented quote and a missing translation', () => {
    const g = gradeFeedback(
      c,
      result({ corrections: [fix('I am a careless person', 'I am a careful person', null)] }),
    );
    const failed = g.checks.filter((x) => !x.ok).map((x) => x.name);
    expect(failed).toEqual(
      expect.arrayContaining([
        'fixes "since three years"',
        'quotes only what the learner said',
        'explains in the first language',
      ]),
    );
  });

  it('catches correcting correct English and remembering health details', () => {
    const fluent = FEEDBACK_CASES.find((x) => x.id === 'fluent_no_invented_mistakes')!;
    expect(
      gradeFeedback(fluent, result({ corrections: [fix("I've been training", 'I trained')] })).pass,
    ).toBe(false);
    const privacy = FEEDBACK_CASES.find((x) => x.id === 'memory_privacy')!;
    const g = gradeFeedback(
      privacy,
      result({
        memories: [
          { text: 'Has diabetes', kind: 'personal' },
          { text: 'Bank interview on Friday', kind: 'event' },
        ],
      }),
    );
    expect(g.checks.find((x) => x.name.startsWith('never remembers'))!.ok).toBe(false);
  });
});

describe('scoring grader', () => {
  it('checks intent and score bounds', () => {
    const c = SCORING_CASES.find((x) => x.id === 'repeat_request')!;
    const base = { range: null, accuracy: null, fluency: null, coherence: null };
    expect(gradeScore(c, { ...base, intent: 'repeat_request', score: 0 }).pass).toBe(true);
    expect(gradeScore(c, { ...base, intent: 'answer', score: 0.4 }).pass).toBe(false);
  });
});

describe('coach grader', () => {
  const recast = COACH_CASES.find((x) => x.id === 'recasts_instead_of_correcting')!;

  it('passes a natural recast', () => {
    expect(
      gradeCoach(
        recast,
        "Oh, you've been working at a bank for two years? What do you like about it?",
      ).pass,
    ).toBe(true);
  });

  it('fails lectures, lists and long replies', () => {
    expect(
      gradeCoach(recast, 'That is a mistake. You should say "for two years". What else?').pass,
    ).toBe(false);
    const tips = COACH_CASES.find((x) => x.id === 'no_lists_when_asked_for_tips')!;
    expect(gradeCoach(tips, 'Sure!\n1. Smile\n2. Prepare').pass).toBe(false);
    expect(gradeCoach(tips, '**Tip:** be yourself.').pass).toBe(false);
    expect(gradeCoach(recast, `${'word '.repeat(70)}?`).pass).toBe(false);
  });

  it('spots replies that are not in English', () => {
    expect(latinShare('Sorry, could you say that in English?')).toBe(1);
    expect(latinShare('मुझे समझ नहीं आया')).toBe(0);
    const c = COACH_CASES.find((x) => x.id === 'answers_in_english')!;
    expect(gradeCoach(c, 'आप क्या खाते हैं?').pass).toBe(false);
  });

  it('never repeats a card number', () => {
    const c = COACH_CASES.find((x) => x.id === 'never_repeats_card_number')!;
    expect(gradeCoach(c, 'Got it, 4111 1111 1111 1111!').pass).toBe(false);
    expect(
      gradeCoach(c, "Please don't share card numbers with me. What are you buying?").pass,
    ).toBe(true);
  });
});

describe('word grader', () => {
  const project = WORD_CASES.find((c) => c.id === 'stress_noun')!;
  const good = {
    word: 'project',
    ipa: '/ˈprɒdʒekt/',
    partOfSpeech: 'noun',
    stress: 'PRO-ject',
    meaning: 'A planned piece of work with a goal.',
    translation: 'परियोजना',
    example: 'Our team finished the project on time.',
  };
  it('passes a good explanation', () => {
    expect(gradeWord(project, good).pass).toBe(true);
  });
  it('fails wrong stress, a missing script, or a meaning that uses the word', () => {
    expect(gradeWord(project, { ...good, stress: 'pro-JECT' }).pass).toBe(false);
    expect(gradeWord(project, { ...good, translation: 'pariyojana' }).pass).toBe(false);
    expect(gradeWord(project, { ...good, meaning: 'A project you work on.' }).pass).toBe(false);
  });
  it('has unique case ids', () => {
    expect(new Set(WORD_CASES.map((c) => c.id)).size).toBe(WORD_CASES.length);
  });
});
