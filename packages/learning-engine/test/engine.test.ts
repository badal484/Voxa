import { CEFR_LEVELS, SCENARIOS } from '@voxa/shared';
import { describe, expect, it } from 'vitest';
import {
  applyEvidence,
  buildJourney,
  estimate,
  expectedScore,
  findPlacementItem,
  findSkill,
  initialState,
  isBeaten,
  isMastered,
  itemDifficulty,
  newReviewState,
  PLACEMENT_ITEMS,
  placementResult,
  planToday,
  previewIntervals,
  priorFromPrevious,
  priorFromSelfRating,
  review,
  scoreReadAloud,
  scoreToTheta,
  selectNextItem,
  SKILLS,
  stopReason,
  subScores,
  thetaToScore,
  updateAbility,
  validateGraph,
  weeksToScore,
  type AnsweredItem,
  type LearnerSnapshot,
  type SkillState,
} from '../src/index.js';

const NOW = new Date('2026-12-23T10:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe('skill graph', () => {
  it('is valid: known prerequisites, no cycles, sensible levels and weights', () => {
    expect(validateGraph(SKILLS)).toEqual([]);
    expect(SKILLS.length).toBeGreaterThanOrEqual(100);
  });

  it('detects cycles and unknown prerequisites', () => {
    const a = { ...SKILLS[0]!, id: 'x.a', prerequisites: ['x.b'] };
    const b = { ...SKILLS[0]!, id: 'x.b', prerequisites: ['x.a', 'x.missing'] };
    const errors = validateGraph([a, b]);
    expect(errors.some((e) => e.startsWith('cycle'))).toBe(true);
    expect(errors).toContain('x.b: unknown prerequisite x.missing');
  });

  it('every scenario practises known skills, within a valid level range', () => {
    for (const s of SCENARIOS) {
      for (const id of s.skills) expect(findSkill(id), `${s.id} → ${id}`).toBeDefined();
      expect(CEFR_LEVELS.indexOf(s.minLevel)).toBeLessThanOrEqual(CEFR_LEVELS.indexOf(s.maxLevel));
    }
  });
});

/** A simulated learner who answers items at their true ability, deterministically. */
function simulate(trueTheta: number, selfRating: number) {
  let ability = priorFromSelfRating(selfRating);
  const answered: AnsweredItem[] = [];
  for (;;) {
    const item = selectNextItem(ability, answered);
    if (!item) break;
    const p = expectedScore(trueTheta, itemDifficulty(item));
    answered.push({ itemId: item.id, scoreFraction: p });
    ability = updateAbility(ability, itemDifficulty(item), p);
    if (stopReason(ability, answered)) break;
  }
  return { ability, answered, reason: stopReason(ability, answered) };
}

describe('placement (IRT)', () => {
  it('maps between score and ability on one scale', () => {
    expect(thetaToScore(0)).toBe(50);
    expect(thetaToScore(scoreToTheta(64))).toBe(64);
    expect(thetaToScore(10)).toBe(100);
  });

  it('moves ability towards the evidence and shrinks uncertainty', () => {
    const start = { theta: 0, variance: 1.5 };
    const good = updateAbility(start, 0, 1);
    const bad = updateAbility(start, 0, 0);
    expect(good.theta).toBeGreaterThan(0);
    expect(bad.theta).toBeLessThan(0);
    expect(good.variance).toBeLessThan(start.variance);
  });

  it.each([
    ['A2 learner who says they are advanced', scoreToTheta(35), 5],
    ['B1 learner', scoreToTheta(47), 3],
    ['B2 learner who is modest', scoreToTheta(66), 2],
    ['C1 learner', scoreToTheta(84), 4],
  ])('places a %s close to their true level', (_name, trueTheta, selfRating) => {
    const { ability, answered } = simulate(trueTheta, selfRating);
    expect(answered.length).toBeGreaterThanOrEqual(4);
    expect(answered.length).toBeLessThanOrEqual(7);
    expect(Math.abs(thetaToScore(ability.theta) - thetaToScore(trueTheta))).toBeLessThanOrEqual(12);
  });

  it('starts with the warm-up, never repeats an item and varies the task kind', () => {
    const { answered } = simulate(scoreToTheta(50), 3);
    expect(answered[0]!.itemId).toBe('warm_name');
    expect(new Set(answered.map((a) => a.itemId)).size).toBe(answered.length);
    const kinds = answered.map((a) => findPlacementItem(a.itemId)!.kind);
    for (let i = 1; i < kinds.length; i++) {
      if (kinds[i] === 'read_aloud') expect(kinds[i - 1]).not.toBe('read_aloud');
    }
  });

  it('stops kindly for a true beginner after two unanswered items', () => {
    const answered = [
      { itemId: 'warm_name', scoreFraction: 0.1 },
      { itemId: 'a1_family', scoreFraction: 0 },
    ];
    const ability = estimate(priorFromSelfRating(1), answered);
    expect(stopReason(ability, answered)).toBe('beginner');
    expect(placementResult(ability).cefrLevel).toBe('A1');
  });

  it('check-ins start from the previous estimate and avoid used items', () => {
    const prior = priorFromPrevious({ theta: 0.8, variance: 0.1 });
    expect(prior).toEqual({ theta: 0.8, variance: 0.6 });
    const exclude = new Set(['warm_name', 'b2_remote']);
    const first = selectNextItem(prior, [], { exclude });
    expect(first?.id).not.toBe('warm_name');
    expect(first?.id).not.toBe('b2_remote');
  });

  it('reports a range around the score', () => {
    const r = placementResult({ theta: 0, variance: 0.25 });
    expect(r).toEqual({ score: 50, cefrLevel: 'B1', range: [42, 58] });
  });

  it('scores read-aloud by the words recognised', () => {
    const target = PLACEMENT_ITEMS.find((i) => i.id === 'a1_read')!.display!;
    expect(scoreReadAloud(target, 'I live in a small flat with my sister')).toBe(1);
    expect(scoreReadAloud(target, 'I live in small flat')).toBeCloseTo(5 / 9);
    expect(scoreReadAloud(target, '')).toBe(0);
  });

  it('turns criterion levels into sub-scores', () => {
    expect(
      subScores([
        { range: 'B1', accuracy: 'A2' },
        { range: 'B2', accuracy: null },
      ]),
    ).toEqual({
      range: 56,
      accuracy: 35,
      fluency: null,
      coherence: null,
      pronunciation: null,
    });
  });

  it('estimates weeks to a target from daily minutes', () => {
    expect(weeksToScore(48, 60, 10)).toBe(12);
    expect(weeksToScore(48, 60, 25)).toBe(5);
    expect(weeksToScore(70, 60, 10)).toBe(0);
  });
});

describe('mastery', () => {
  const at = (day: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00Z`);

  it('starts from the learner level', () => {
    expect(initialState('A2', 'B2').mastery).toBeGreaterThan(initialState('B2', 'B2').mastery);
    expect(initialState('C1', 'A2').mastery).toBeLessThan(0.2);
  });

  it('needs correct free use on three different days to count as mastered', () => {
    let s: SkillState = initialState('B1', 'B1');
    for (let i = 0; i < 6; i++) s = applyEvidence(s, 'free_correct', at(1)); // all one day
    expect(s.mastery).toBeGreaterThan(0.85);
    expect(isMastered(s)).toBe(false);
    s = applyEvidence(s, 'free_correct', at(3));
    s = applyEvidence(s, 'free_correct', at(5));
    expect(isMastered(s)).toBe(true);
    expect(s.masteredAt).toBe(at(5).toISOString());
  });

  it('drills count less than free speech, and mistakes lower mastery', () => {
    const base = initialState('B1', 'B1');
    expect(applyEvidence(base, 'drill_correct', NOW).mastery).toBeLessThan(
      applyEvidence(base, 'free_correct', NOW).mastery,
    );
    const wrong = applyEvidence(base, 'free_incorrect', NOW);
    expect(wrong.mastery).toBeLessThan(base.mastery);
    expect(wrong.lastIncorrectAt).toBe(NOW.toISOString());
  });

  it('a mastered skill returns to practice after repeated mistakes', () => {
    let s: SkillState = { ...initialState('B1', 'B1'), mastery: 0.9, correctDays: ['a', 'b', 'c'] };
    s = applyEvidence(s, 'free_correct', at(10));
    expect(s.masteredAt).not.toBeNull();
    for (let i = 0; i < 4; i++) s = applyEvidence(s, 'free_incorrect', at(11));
    expect(s.masteredAt).toBeNull();
  });
});

describe('review (FSRS)', () => {
  it('schedules a new card for tomorrow and pushes good answers further out', () => {
    const card = newReviewState(NOW);
    expect(new Date(card.due).getTime() - NOW.getTime()).toBe(86_400_000);
    const due = new Date(card.due);
    const again = review(card, 'again', due);
    const good = review(card, 'good', due);
    expect(new Date(good.due).getTime()).toBeGreaterThan(new Date(again.due).getTime());
    const iv = previewIntervals(card, due);
    expect(new Date(iv.easy).getTime()).toBeGreaterThanOrEqual(new Date(iv.good).getTime());
  });

  it('counts a phrase as beaten once it is remembered for a month', () => {
    let card = newReviewState(NOW);
    let t = new Date(card.due);
    for (let i = 0; i < 6 && !isBeaten(card); i++) {
      card = review(card, 'good', t);
      t = new Date(card.due);
    }
    expect(isBeaten(card)).toBe(true);
  });
});

const learner = (over: Partial<LearnerSnapshot> = {}): LearnerSnapshot => ({
  goal: 'job_interview',
  level: 'B1',
  skills: new Map(),
  ...over,
});

describe('planner', () => {
  it('asks a new learner to find their level first', () => {
    const plan = planToday({
      learner: learner(),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: null,
      now: NOW,
    });
    expect(plan.action).toEqual({ kind: 'placement' });
  });

  it('suggests a check-in every 14 days', () => {
    const plan = planToday({
      learner: learner(),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: daysAgo(15),
      now: NOW,
    });
    expect(plan.action.kind).toBe('checkin');
  });

  it('gives an interview learner interview practice first', () => {
    const plan = planToday({
      learner: learner(),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: daysAgo(2),
      now: NOW,
    });
    expect(plan.action).toMatchObject({ kind: 'conversation' });
    const id = plan.action.kind === 'conversation' ? plan.action.scenarioId : '';
    expect(SCENARIOS.find((s) => s.id === id)?.goals).toContain('job_interview');
    expect(plan.focus.length).toBeGreaterThan(0);
  });

  it('targets a recurring mistake and explains why', () => {
    const pp = findSkill('g.present_perfect')!;
    const skills = new Map([
      [pp.id, applyEvidence(initialState('B1', 'B1'), 'free_incorrect', daysAgo(1))],
    ]);
    const plan = planToday({
      learner: learner({ skills }),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: daysAgo(2),
      now: NOW,
    });
    expect(plan.why).toEqual({ type: 'recurring', skill: pp });
    expect(plan.focus[0]?.id).toBe(pp.id);
  });

  it('does not repeat yesterday’s conversation', () => {
    const first = planToday({
      learner: learner(),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: daysAgo(2),
      now: NOW,
    });
    const id = first.action.kind === 'conversation' ? first.action.scenarioId : '';
    const second = planToday({
      learner: learner(),
      scenarios: SCENARIOS,
      recent: [{ scenarioId: id, at: daysAgo(0.2) }],
      lastAssessmentAt: daysAgo(2),
      now: NOW,
    });
    expect(second.action).not.toEqual(first.action);
  });

  it('avoids conversations far above the learner’s level', () => {
    const plan = planToday({
      learner: learner({ goal: 'work', level: 'A1' }),
      scenarios: SCENARIOS,
      recent: [],
      lastAssessmentAt: daysAgo(2),
      now: NOW,
    });
    const id = plan.action.kind === 'conversation' ? plan.action.scenarioId : '';
    expect(['meeting_disagree', 'salary_negotiation']).not.toContain(id);
  });

  it('builds a journey with prerequisites before the goals that need them', () => {
    const weeks = buildJourney(learner());
    expect(weeks.length).toBeGreaterThan(4);
    const order = weeks.map((w) => w.theme.id);
    expect(order.indexOf('cd.past_experience')).toBeLessThan(order.indexOf('cd.star_answer'));
    expect(order.indexOf('cd.describe_job')).toBeLessThan(order.indexOf('cd.strengths_weaknesses'));
    // Interview essentials come early for an interview learner.
    expect(order.slice(0, 3)).toContain('cd.past_experience');
  });

  it('leaves mastered goals out of the journey', () => {
    const done: SkillState = {
      ...initialState('A2', 'B1'),
      mastery: 0.95,
      masteredAt: NOW.toISOString(),
    };
    const weeks = buildJourney(learner({ skills: new Map([['cd.describe_job', done]]) }));
    expect(weeks.map((w) => w.theme.id)).not.toContain('cd.describe_job');
  });
});
