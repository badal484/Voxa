import { REVIEW_RATINGS } from '@voxa/shared';
import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  type State,
  type Card,
  type Grade,
} from 'ts-fsrs';

/**
 * Spaced review of the learner's own corrections (the notebook), scheduled with FSRS so each
 * phrase comes back just before it would be forgotten.
 */
export type ReviewRating = (typeof REVIEW_RATINGS)[number];

const GRADES: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** Stored form of a card: plain JSON with ISO dates. */
export interface ReviewState {
  due: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: 'new' | 'learning' | 'review' | 'relearning';
  lastReview: string | null;
}

/** A phrase counts as "beaten" once it is remembered for a month or more. */
export const BEATEN_STABILITY_DAYS = 30;

const scheduler = fsrs(
  generatorParameters({ request_retention: 0.9, maximum_interval: 365, enable_fuzz: false }),
);

const STATE_NAMES = ['new', 'learning', 'review', 'relearning'] as const;

function toState(card: Card): ReviewState {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: STATE_NAMES[card.state] ?? 'new',
    lastReview: card.last_review ? card.last_review.toISOString() : null,
  };
}

function toCard(s: ReviewState): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: 0,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: STATE_NAMES.indexOf(s.state) as State,
    ...(s.lastReview ? { last_review: new Date(s.lastReview) } : {}),
  };
}

/** A new card, first due a day after the mistake (sleep helps memory). */
export function newReviewState(now: Date): ReviewState {
  const card = createEmptyCard(now);
  card.due = new Date(now.getTime() + 86_400_000);
  return toState(card);
}

export function review(state: ReviewState, rating: ReviewRating, now: Date): ReviewState {
  return toState(scheduler.next(toCard(state), now, GRADES[rating]).card);
}

/** When each rating would bring the card back, for the buttons ("in 3 days"). */
export function previewIntervals(state: ReviewState, now: Date): Record<ReviewRating, string> {
  const out = {} as Record<ReviewRating, string>;
  for (const r of REVIEW_RATINGS) out[r] = review(state, r, now).due;
  return out;
}

export function isBeaten(state: ReviewState): boolean {
  return state.state === 'review' && state.stability >= BEATEN_STABILITY_DAYS;
}
