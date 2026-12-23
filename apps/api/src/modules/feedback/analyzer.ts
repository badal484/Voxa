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
      }),
    )
    .describe(
      'At most 3 corrections, most useful first. Empty if there is nothing worth correcting.',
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
}

/** Thrown when retrying cannot help (e.g. the request was declined); the job stops retrying. */
export class PermanentFeedbackError extends Error {}

export interface FeedbackAnalyzer {
  analyze(input: FeedbackInput): Promise<FeedbackResult>;
}
