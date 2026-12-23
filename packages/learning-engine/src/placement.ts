import { scoreToCefr, type CefrLevel } from '@voxa/shared';

/**
 * Adaptive placement and check-ins with a one-parameter (Rasch) IRT model.
 *
 * Ability θ and item difficulty share a logit scale. The Voxa speaking score is a linear map of θ
 * (score = 50 + 15θ), so difficulty can be written as the score a learner needs for a 50% chance.
 */
export const SCORE_PER_LOGIT = 15;
export const SCORE_AT_ZERO = 50;

export const thetaToScore = (theta: number) =>
  Math.round(Math.min(100, Math.max(0, SCORE_AT_ZERO + SCORE_PER_LOGIT * theta)));
export const scoreToTheta = (score: number) => (score - SCORE_AT_ZERO) / SCORE_PER_LOGIT;

/** Typical score for a level: the middle of its band. */
export const LEVEL_SCORE: Record<CefrLevel, number> = {
  A1: 15,
  A2: 35,
  B1: 47,
  'B1+': 56,
  B2: 64,
  'B2+': 73,
  C1: 84,
  C2: 95,
};
export const levelTheta = (level: CefrLevel) => scoreToTheta(LEVEL_SCORE[level]);

export function expectedScore(theta: number, difficulty: number): number {
  return 1 / (1 + Math.exp(-(theta - difficulty)));
}

export interface Ability {
  theta: number;
  variance: number;
}

/** Bayesian update after one item; scoreFraction is 0–1 (partial credit allowed). */
export function updateAbility(
  ability: Ability,
  difficulty: number,
  scoreFraction: number,
): Ability {
  const p = expectedScore(ability.theta, difficulty);
  const info = p * (1 - p);
  const variance = 1 / (1 / ability.variance + info);
  const s = Math.min(1, Math.max(0, scoreFraction));
  return { theta: ability.theta + variance * (s - p), variance };
}

export const PLACEMENT_ITEM_KINDS = [
  'warm_up',
  'read_aloud',
  'answer',
  'role_play',
  'opinion',
] as const;
export type PlacementItemKind = (typeof PLACEMENT_ITEM_KINDS)[number];

export interface PlacementItem {
  id: string;
  kind: PlacementItemKind;
  /** The level this item is written for; its difficulty is that level's θ. */
  level: CefrLevel;
  /** What the coach says. */
  prompt: string;
  /** Text shown on screen (read-aloud sentences). */
  display?: string;
  /** What a good answer at this level shows, for the scorer. */
  lookFor: string;
}

// prettier-ignore
export const PLACEMENT_ITEMS: readonly PlacementItem[] = [
  { id: 'warm_name', kind: 'warm_up', level: 'A1', prompt: "Let's start easy. What's your name, and where are you from?", lookFor: 'Says a name and a place, even in a few words.' },
  { id: 'a1_family', kind: 'answer', level: 'A1', prompt: 'Tell me about your family. Who do you live with?', lookFor: 'Simple sentences about family members; basic words, may be short.' },
  { id: 'a1_read', kind: 'read_aloud', level: 'A1', prompt: 'Please read this sentence out loud.', display: 'I live in a small flat with my sister.', lookFor: 'Reads the sentence so every word is recognisable.' },
  { id: 'a1_food', kind: 'answer', level: 'A1', prompt: 'What do you like to eat and drink?', lookFor: 'Names foods and says what they like.' },
  { id: 'a2_day', kind: 'answer', level: 'A2', prompt: 'What does a normal day look like for you, from morning to evening?', lookFor: 'Connected sentences in present simple with time words (first, then, after work).' },
  { id: 'a2_weekend', kind: 'answer', level: 'A2', prompt: 'What did you do last weekend?', lookFor: 'Past simple verbs, a few connected events.' },
  { id: 'a2_read', kind: 'read_aloud', level: 'A2', prompt: 'Please read this out loud.', display: 'Yesterday we finished the report and sent it to our manager.', lookFor: 'Clear reading, past endings audible.' },
  { id: 'a2_order', kind: 'role_play', level: 'A2', prompt: "Let's pretend I'm a waiter. Good evening! What would you like to order?", lookFor: 'A polite request (I would like / Can I have) with a food item.' },
  { id: 'a2_town', kind: 'answer', level: 'A2', prompt: 'Describe the town or city where you live. What is it like?', lookFor: 'Simple description with adjectives and there is / there are.' },
  { id: 'b1_job', kind: 'answer', level: 'B1', prompt: 'Tell me about your work or studies. How long have you been doing it, and what do you enjoy about it?', lookFor: 'Present perfect with for/since, reasons, several connected sentences.' },
  { id: 'b1_problem', kind: 'role_play', level: 'B1', prompt: "Imagine you're in a hotel and your room is too noisy. I'm the receptionist. Good evening, how can I help?", lookFor: 'Explains the problem politely and asks for a solution.' },
  { id: 'b1_story', kind: 'answer', level: 'B1', prompt: 'Tell me about a time something went wrong, and what you did about it.', lookFor: 'A short story with past tenses, sequence and an outcome.' },
  { id: 'b1_plans', kind: 'answer', level: 'B1', prompt: 'What are your plans for the next year, and why?', lookFor: 'Future forms (going to, will, hope to) with reasons.' },
  { id: 'b1_read', kind: 'read_aloud', level: 'B1', prompt: 'Please read this out loud.', display: "I've been working on this project since March, and it's almost finished.", lookFor: 'Fluent reading with contractions and natural stress.' },
  { id: 'b1p_advice', kind: 'answer', level: 'B1+', prompt: 'A friend wants to learn English quickly. What advice would you give them, and why?', lookFor: 'Suggestions with should/could, reasons and examples, a structured answer.' },
  { id: 'b1p_decline', kind: 'role_play', level: 'B1+', prompt: "I'm your manager. Could you work this Saturday? We really need help.", lookFor: 'Declines or negotiates politely (I\'m afraid…, would it be possible…).' },
  { id: 'b2_remote', kind: 'opinion', level: 'B2', prompt: 'Some people think everyone should work from home. What do you think? Give me the pros and cons.', lookFor: 'A clear opinion, contrast (however, on the other hand), examples, range of vocabulary.' },
  { id: 'b2_change', kind: 'answer', level: 'B2', prompt: 'How has technology changed the way people in your country work or study?', lookFor: 'Extended answer comparing past and present, present perfect, cause and effect.' },
  { id: 'b2_if', kind: 'opinion', level: 'B2', prompt: 'If you could change one thing about your city, what would it be and why?', lookFor: 'Second conditional, justification, some precise vocabulary.' },
  { id: 'b2p_persuade', kind: 'role_play', level: 'B2+', prompt: "I'm your manager and I want to cancel your team's project to save money. Convince me to keep it.", lookFor: 'Persuasive structure, polite disagreement, hedging, strong reasons.' },
  { id: 'b2p_ai', kind: 'opinion', level: 'B2+', prompt: 'Do you think artificial intelligence will create more jobs than it destroys? Why?', lookFor: 'Balanced argument, speculation (might, likely), abstract vocabulary.' },
  { id: 'c1_tradeoff', kind: 'opinion', level: 'C1', prompt: 'Should governments limit how many hours people can work each week? Discuss the trade-offs.', lookFor: 'Nuanced argument, precise vocabulary, complex sentences, coherent and fluent.' },
  { id: 'c1_failure', kind: 'answer', level: 'C1', prompt: 'Tell me about a decision you regret, and what it taught you about yourself.', lookFor: 'Reflective, past perfect and third conditional, idiomatic and precise language.' },
  { id: 'c2_culture', kind: 'opinion', level: 'C2', prompt: 'Some argue that a global language erases local cultures. How far do you agree?', lookFor: 'Sophisticated, flexible argument with idiomatic control and subtle distinctions.' },
];

const ITEMS_BY_ID = new Map(PLACEMENT_ITEMS.map((i) => [i.id, i]));
export const findPlacementItem = (id: string) => ITEMS_BY_ID.get(id);
export const itemDifficulty = (item: PlacementItem) => levelTheta(item.level);

/** Self-assessment (1 = "I know a few words" … 5 = "comfortable, want to sound professional"). */
export function priorFromSelfRating(rating: number | null | undefined): Ability {
  // Conservative: people tend to rate themselves higher than they test.
  const thetas = [-2.0, -1.0, -0.3, 0.4, 1.0];
  const index = rating && rating >= 1 && rating <= 5 ? rating - 1 : 2;
  return { theta: thetas[index]!, variance: 1.5 };
}

/** A check-in starts from the last estimate, so one bad day cannot erase real progress. */
export function priorFromPrevious(previous: Ability): Ability {
  return { theta: previous.theta, variance: Math.max(previous.variance, 0.6) };
}

export interface AnsweredItem {
  itemId: string;
  scoreFraction: number;
}

export const MAX_ITEMS = 7;
export const MIN_ITEMS = 4;
const TARGET_VARIANCE = 0.3;

/** The next item: closest difficulty to current ability (most informative), varied in kind. */
export function selectNextItem(
  ability: Ability,
  answered: readonly AnsweredItem[],
  options: { exclude?: ReadonlySet<string>; items?: readonly PlacementItem[] } = {},
): PlacementItem | null {
  const items = options.items ?? PLACEMENT_ITEMS;
  const used = new Set(answered.map((a) => a.itemId));
  if (answered.length === 0) {
    const warm = items.find((i) => i.kind === 'warm_up' && !options.exclude?.has(i.id));
    if (warm) return warm;
  }
  const lastKind = answered.length
    ? ITEMS_BY_ID.get(answered[answered.length - 1]!.itemId)?.kind
    : undefined;
  let best: PlacementItem | null = null;
  let bestCost = Infinity;
  for (const item of items) {
    if (item.kind === 'warm_up' || used.has(item.id) || options.exclude?.has(item.id)) continue;
    let cost = Math.abs(itemDifficulty(item) - ability.theta);
    if (item.kind === lastKind) cost += 0.35; // prefer a different kind of task
    if (item.kind === 'read_aloud') cost += 0.25; // tells us less about speaking ability
    if (cost < bestCost) {
      bestCost = cost;
      best = item;
    }
  }
  return best;
}

export type StopReason = 'confident' | 'max_items' | 'beginner' | 'no_items';

/** Whether the test can end. Beginners who can't answer the first two items stop kindly. */
export function stopReason(ability: Ability, answered: readonly AnsweredItem[]): StopReason | null {
  if (answered.length >= 2 && answered.slice(0, 2).every((a) => a.scoreFraction < 0.15))
    return 'beginner';
  if (answered.length >= MAX_ITEMS) return 'max_items';
  if (answered.length >= MIN_ITEMS && ability.variance < TARGET_VARIANCE) return 'confident';
  return null;
}

/** Runs all answers through the model (used to rebuild state and in tests). */
export function estimate(prior: Ability, answered: readonly AnsweredItem[]): Ability {
  return answered.reduce((ab, a) => {
    const item = ITEMS_BY_ID.get(a.itemId);
    return item ? updateAbility(ab, itemDifficulty(item), a.scoreFraction) : ab;
  }, prior);
}

export interface PlacementResult {
  score: number;
  cefrLevel: CefrLevel;
  /** About one standard error either side. */
  range: [number, number];
}

export function placementResult(ability: Ability): PlacementResult {
  const score = thetaToScore(ability.theta);
  const se = Math.round(SCORE_PER_LOGIT * Math.sqrt(ability.variance));
  return {
    score,
    cefrLevel: scoreToCefr(score),
    range: [Math.max(0, score - se), Math.min(100, score + se)],
  };
}

/** Read-aloud is scored locally: the share of the target words speech recognition heard. */
export function scoreReadAloud(target: string, heard: string): number {
  const words = (s: string) =>
    s
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/[^\p{L}\p{N}\s']/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const want = words(target);
  if (want.length === 0) return 0;
  const got = new Map<string, number>();
  for (const w of words(heard)) got.set(w, (got.get(w) ?? 0) + 1);
  let hits = 0;
  for (const w of want) {
    const n = got.get(w) ?? 0;
    if (n > 0) {
      hits++;
      got.set(w, n - 1);
    }
  }
  return hits / want.length;
}

/**
 * Sub-scores (0–100) from the scorer's per-criterion levels, averaged over the items where the
 * criterion was rated. Null when there is no evidence for a criterion.
 */
export const CRITERIA = ['range', 'accuracy', 'fluency', 'coherence', 'pronunciation'] as const;
export type Criterion = (typeof CRITERIA)[number];

export function subScores(
  ratings: ReadonlyArray<Partial<Record<Criterion, CefrLevel | null>>>,
): Record<Criterion, number | null> {
  const out = {} as Record<Criterion, number | null>;
  for (const c of CRITERIA) {
    const values = ratings.map((r) => r[c]).filter((v): v is CefrLevel => !!v);
    out[c] = values.length
      ? Math.round(values.reduce((sum, v) => sum + LEVEL_SCORE[v], 0) / values.length)
      : null;
  }
  return out;
}

/** Weeks of practice to reach a target score, assuming ~1 point a week per 10 minutes a day. */
export function weeksToScore(current: number, target: number, dailyMinutes: number): number {
  const points = Math.max(0, target - current);
  const perWeek = Math.max(0.3, dailyMinutes / 10);
  return Math.ceil(points / perWeek);
}
