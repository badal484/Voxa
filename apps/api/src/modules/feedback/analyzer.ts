import { CORRECTION_CATEGORIES } from '@voxa/shared';
import { z } from 'zod';

/** What the analysis returns: one line of praise and up to three fixes, most useful first. */
export const feedbackResultSchema = z.object({
  praise: z
    .string()
    .describe(
      'One or two sentences, addressed to the learner as "you", naming something specific they did well.',
    ),
  corrections: z
    .array(
      z.object({
        category: z.enum(CORRECTION_CATEGORIES),
        original: z.string().describe("The learner's words, quoted from the transcript."),
        corrected: z
          .string()
          .describe('A natural way to say it, as close to the original as possible.'),
        explanation: z.string().describe('Why, in one or two short sentences of simple English.'),
        explanationNative: z
          .string()
          .nullable()
          .describe(
            "The explanation in the learner's first language, or null if that language is English.",
          ),
        skillId: z
          .string()
          .nullable()
          .describe('The id of the skill from the skill list this mistake belongs to, or null.'),
      }),
    )
    .describe(
      'At most 3 corrections, most useful first. Empty if there is nothing worth correcting.',
    ),
  skillEvidence: z
    .array(
      z.object({
        skillId: z.string().describe('An id from the skill list.'),
        outcome: z
          .enum(['correct', 'incorrect', 'avoided', 'self_corrected'])
          .describe(
            'correct: used it correctly. incorrect: used it wrongly. avoided: used a simpler form where this one was natural. self_corrected: made the mistake, then fixed it themselves.',
          ),
        quote: z.string().describe("The learner's words that show it, quoted from the transcript."),
      }),
    )
    .describe(
      'Up to 10 clear observations about skills from the list, from the learner turns only. Skip anything uncertain.',
    ),
  memories: z
    .array(
      z.object({
        text: z
          .string()
          .describe(
            'A short fact about the learner in the third person, e.g. "Works as a nurse in Manila" or "Has a job interview on Friday".',
          ),
        kind: z.enum(['personal', 'work', 'goal', 'event', 'preference']),
      }),
    )
    .describe(
      'Up to 3 new facts the learner shared that a good coach would remember and bring up later. Never health, religion, politics, sexuality, finances, exact addresses, contact or ID details. Empty if nothing worth remembering.',
    ),
});
export type FeedbackResult = z.infer<typeof feedbackResultSchema>;

export interface FeedbackInput {
  scenarioTitle: string;
  learnerTask: string;
  learner: {
    nativeLanguageName: string | null;
    cefrLevel: string | null;
    goal: string | null;
    correctionStyle: string;
  };
  transcript: Array<{ role: 'coach' | 'learner'; text: string }>;
  /** Skills to look for: id and learner-facing title. */
  skills: Array<{ id: string; title: string }>;
  /** Facts the coach already knows, so the analysis does not repeat them. */
  knownMemories: string[];
}

/** Thrown when retrying cannot help (e.g. the request was declined); the job stops retrying. */
export class PermanentFeedbackError extends Error {}

export interface FeedbackAnalyzer {
  analyze(input: FeedbackInput): Promise<FeedbackResult>;
}
