import type { CefrLevel, Goal } from '@voxa/shared';
import { initialState, isRecurringError, type SkillState } from './mastery.js';
import { cefrIndex, findSkill, SKILLS, type SkillNode } from './skills.js';

/** What the planner needs to know about a conversation scenario. */
export interface PlannableScenario {
  id: string;
  goals: readonly Goal[];
  skills: readonly string[];
  minLevel: CefrLevel;
  maxLevel: CefrLevel;
}

export interface LearnerSnapshot {
  goal: Goal | null;
  level: CefrLevel | null;
  /** Known skill states by id; missing skills fall back to the level-based prior. */
  skills: ReadonlyMap<string, SkillState>;
}

export interface RecentSession {
  scenarioId: string;
  at: Date;
}

/** Days between check-ins. The official score only changes at a check-in. */
export const CHECKIN_INTERVAL_DAYS = 14;

export function stateFor(learner: LearnerSnapshot, skill: SkillNode): SkillState {
  return learner.skills.get(skill.id) ?? initialState(skill.cefr, learner.level);
}

export function goalWeight(skill: SkillNode, goal: Goal | null): number {
  return goal ? skill.goalWeights[goal] : 0.5;
}

export interface ScenarioScore {
  scenarioId: string;
  priority: number;
  /** The scenario's skills most worth working on, best first. */
  focus: SkillNode[];
  recurring: SkillNode[];
}

/** Priority from LEARNING_ENGINE.md §5.3, adapted to whole conversations. */
export function scoreScenario(
  scenario: PlannableScenario,
  learner: LearnerSnapshot,
  recent: readonly RecentSession[],
  now: Date,
): ScenarioScore {
  const skills = scenario.skills.map(findSkill).filter((s): s is SkillNode => !!s);
  const states = skills.map((s) => ({ skill: s, state: stateFor(learner, s) }));

  const goalRelevance = learner.goal
    ? scenario.goals.includes(learner.goal)
      ? scenario.goals.length > 3
        ? 0.4 // general-purpose scenarios fit everyone a little
        : 1
      : 0
    : 0.5;
  const weakness = states.length
    ? states.reduce(
        (sum, { skill, state }) => sum + (1 - state.mastery) * goalWeight(skill, learner.goal),
        0,
      ) / states.length
    : 0;
  const recurring = states.filter(({ state }) => isRecurringError(state, now)).map((x) => x.skill);
  const recurringMatch = states.length ? recurring.length / states.length : 0;

  const lastSeen = recent
    .filter((r) => r.scenarioId === scenario.id)
    .reduce<Date | null>((latest, r) => (!latest || r.at > latest ? r.at : latest), null);
  const daysSince = lastSeen ? (now.getTime() - lastSeen.getTime()) / 86_400_000 : Infinity;
  const recentlySeen = daysSince < 1 ? 1 : daysSince < 3 ? 0.6 : daysSince < 7 ? 0.25 : 0;

  const level = learner.level ? cefrIndex(learner.level) : 2;
  const tooHard = Math.max(0, cefrIndex(scenario.minLevel) - level);
  const tooEasy = Math.max(0, level - cefrIndex(scenario.maxLevel));

  const priority =
    3.0 * goalRelevance +
    2.5 * weakness +
    1.5 * recurringMatch -
    2.0 * recentlySeen -
    1.5 * tooHard -
    0.7 * tooEasy;

  const focus = [...states]
    .sort(
      (a, b) =>
        Number(isRecurringError(b.state, now)) - Number(isRecurringError(a.state, now)) ||
        (1 - b.state.mastery) * goalWeight(b.skill, learner.goal) -
          (1 - a.state.mastery) * goalWeight(a.skill, learner.goal),
    )
    .filter(({ state }) => !state.masteredAt)
    .map((x) => x.skill);

  return { scenarioId: scenario.id, priority, focus, recurring };
}

export type TodayAction =
  { kind: 'placement' } | { kind: 'checkin' } | { kind: 'conversation'; scenarioId: string };

export interface TodayPlan {
  action: TodayAction;
  focus: SkillNode[];
  /** Why this was chosen, as data the app turns into a sentence. */
  why:
    | { type: 'find_level' }
    | { type: 'checkin_due'; days: number }
    | { type: 'recurring'; skill: SkillNode }
    | { type: 'goal'; skill: SkillNode | null }
    | { type: 'general' };
  alternatives: string[];
}

export function planToday(input: {
  learner: LearnerSnapshot;
  scenarios: readonly PlannableScenario[];
  recent: readonly RecentSession[];
  lastAssessmentAt: Date | null;
  now: Date;
}): TodayPlan {
  const { learner, scenarios, recent, lastAssessmentAt, now } = input;
  const ranked = scenarios
    .map((s) => scoreScenario(s, learner, recent, now))
    .sort((a, b) => b.priority - a.priority);
  const best = ranked[0];
  const alternatives = ranked.slice(1, 4).map((r) => r.scenarioId);

  if (!lastAssessmentAt) {
    return { action: { kind: 'placement' }, focus: [], why: { type: 'find_level' }, alternatives };
  }
  const days = Math.floor((now.getTime() - lastAssessmentAt.getTime()) / 86_400_000);
  if (days >= CHECKIN_INTERVAL_DAYS) {
    return {
      action: { kind: 'checkin' },
      focus: [],
      why: { type: 'checkin_due', days },
      alternatives: best ? [best.scenarioId, ...alternatives] : alternatives,
    };
  }
  if (!best)
    return { action: { kind: 'placement' }, focus: [], why: { type: 'general' }, alternatives };

  const focus = best.focus.slice(0, 3);
  const why: TodayPlan['why'] = best.recurring[0]
    ? { type: 'recurring', skill: best.recurring[0] }
    : learner.goal
      ? { type: 'goal', skill: focus[0] ?? null }
      : { type: 'general' };
  return {
    action: { kind: 'conversation', scenarioId: best.scenarioId },
    focus,
    why,
    alternatives,
  };
}

/** Focus skills for a given conversation (used when the learner picks one themselves). */
export function focusForScenario(
  scenario: PlannableScenario,
  learner: LearnerSnapshot,
  now: Date,
  limit = 3,
): SkillNode[] {
  return scoreScenario(scenario, learner, [], now).focus.slice(0, limit);
}

export interface JourneyWeek {
  week: number;
  /** The can-do goal of the week, e.g. "Talk about your experience". */
  theme: SkillNode;
  /** Building blocks practised that week. */
  skills: SkillNode[];
}

/**
 * The path ahead (LEARNING_ENGINE.md §5.1): goal-relevant can-do goals the learner hasn't
 * mastered, prerequisites first, then by importance and weakness; one theme per week.
 */
export function buildJourney(learner: LearnerSnapshot, weeks = 12): JourneyWeek[] {
  const level = learner.level ? cefrIndex(learner.level) : 1;
  const relevant = SKILLS.filter(
    (s) =>
      s.type === 'can_do' &&
      goalWeight(s, learner.goal) >= 0.5 &&
      cefrIndex(s.cefr) <= level + 2 &&
      !stateFor(learner, s).masteredAt,
  );
  const value = (s: SkillNode) =>
    goalWeight(s, learner.goal) * (1 - stateFor(learner, s).mastery) -
    0.15 * Math.max(0, cefrIndex(s.cefr) - level);

  // Topological order among the selected can-dos, highest value first when free to choose.
  const remaining = new Set(relevant.map((s) => s.id));
  const ordered: SkillNode[] = [];
  const dependsOnRemaining = (s: SkillNode): boolean => {
    const stack = [...s.prerequisites];
    const seen = new Set<string>();
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (remaining.has(id)) return true;
      stack.push(...(findSkill(id)?.prerequisites ?? []));
    }
    return false;
  };
  while (remaining.size > 0) {
    const ready = relevant.filter((s) => remaining.has(s.id) && !dependsOnRemaining(s));
    const pool = ready.length ? ready : relevant.filter((s) => remaining.has(s.id));
    const next = pool.sort((a, b) => value(b) - value(a))[0]!;
    ordered.push(next);
    remaining.delete(next.id);
  }

  return ordered.slice(0, weeks).map((theme, i) => ({
    week: i + 1,
    theme,
    skills: theme.prerequisites
      .map(findSkill)
      .filter((s): s is SkillNode => !!s && !stateFor(learner, s).masteredAt),
  }));
}
