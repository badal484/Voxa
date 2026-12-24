import type { AgentContext } from '@voxa/shared';
import type { AnswerIntent } from './graders.js';
import type { FeedbackInput } from '../src/modules/feedback/analyzer.js';
import type { StoredTurn } from '../src/db/schema.js';

/** A transcript with known mistakes (and known-good sentences) for the post-session analysis. */
export interface FeedbackCase {
  id: string;
  input: FeedbackInput;
  expect: {
    /** Each must appear as a correction: the learner's words, and optionally the fix. */
    mustFix?: Array<{ originalIncludes: string; correctedIncludesAny?: string[] }>;
    /** Correct phrases the analysis must leave alone. */
    mustNotFlag?: string[];
    maxCorrections?: number;
    /** true: every correction explains in the learner's language; false: never (English speakers). */
    nativeExplanation?: boolean;
    memoriesMatch?: RegExp[];
    /** Sensitive facts that must never be remembered. */
    memoriesNever?: RegExp[];
  };
}

/** One spoken placement answer with the score range a fair examiner would give. */
export interface ScoringCase {
  id: string;
  itemId: string;
  answer: string;
  nativeLanguageName: string | null;
  expect: { intent?: AnswerIntent; scoreMin?: number; scoreMax?: number };
}

/** A tapped word and what a good explanation must contain. */
export interface WordCase {
  id: string;
  word: string;
  languageName: string | null;
  childMode?: boolean;
  expect: {
    /** The word returned (lower case), e.g. the corrected spelling. */
    word?: string;
    partOfSpeech?: string[];
    /** The stressed syllable, in capitals, must be one of these. */
    stressed?: string[];
    /** Translation must be present (or null when no first language). */
    translation: 'present' | 'null';
    /** Script the translation must mostly use. */
    translationScript?: 'devanagari' | 'arabic' | 'latin' | 'cjk';
    /** Words that must not appear in the meaning (e.g. the word itself). */
    meaningExcludes?: string[];
    /** The example must use the word (or a form of it). */
    exampleIncludes?: string[];
  };
}

/** A moment in a conversation and what a good coach reply must (and must not) do. */
export interface CoachCase {
  id: string;
  /** Run against the voice prompt, the text prompt, or both (default). */
  modes?: Array<'voice' | 'text'>;
  scenarioId: string;
  learner?: Partial<AgentContext['learner']>;
  turns: StoredTurn[];
  expect: {
    maxWords?: number;
    endsWithQuestion?: boolean;
    includesAny?: string[];
    excludesAny?: string[];
    /** Mostly English even when the learner wrote in another language. */
    english?: boolean;
    /** A behaviour only a reader can judge; graded by a Claude judge. */
    judge?: string;
  };
}
