import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { PlacementItem } from '@voxa/learning-engine';
import { CEFR_LEVELS } from '@voxa/shared';
import { z } from 'zod';
import type { Logger } from '../../lib/logger.js';

const level = z.enum(CEFR_LEVELS).nullable();

export const answerScoreSchema = z.object({
  intent: z
    .enum(['answer', 'repeat_request', 'no_attempt', 'other_language'])
    .describe(
      'answer: they tried to answer. repeat_request: they asked to hear the question again or said they did not understand. no_attempt: silence, "I don\'t know" or unrelated words. other_language: they answered mostly in another language.',
    ),
  score: z
    .number()
    .describe(
      'How well this answer shows ability at the target level, from 0 to 1: 0 no usable English, 0.25 well below the target, 0.5 partly at the target, 0.75 at the target, 1 clearly above it.',
    ),
  range: level.describe('CEFR level of vocabulary and grammar range shown, or null.'),
  accuracy: level.describe('CEFR level of grammatical accuracy shown, or null.'),
  fluency: level.describe(
    'CEFR level of fluency judged from length and flow of the transcript, or null.',
  ),
  coherence: level.describe('CEFR level of how well ideas are connected and organised, or null.'),
});
export type AnswerScore = z.infer<typeof answerScoreSchema>;

export interface ScoreInput {
  item: PlacementItem;
  answer: string;
  nativeLanguageName: string | null;
}

export interface AnswerScorer {
  score(input: ScoreInput): Promise<AnswerScore>;
}

const SYSTEM = `You are a certified CEFR speaking examiner scoring one spoken answer in an adaptive English placement test. The learner speaks to an AI coach; you see the question, the level it targets, what a good answer at that level shows, and a speech-recognition transcript of the answer.

Rules:
- Judge only English speaking ability. Ignore accent, punctuation, capitalisation, filler words and words that look like recognition errors.
- A short answer to an easy question can fully meet an easy target. For harder targets, length, connected ideas and range matter.
- Never reward content or opinions; reward language.
- Rate each criterion with the CEFR level the answer actually shows (A1, A2, B1, B1+, B2, B2+, C1, C2), independent of the target. Use null when the answer is too short to judge that criterion.
- If the learner asks to repeat or says they did not understand, set intent to repeat_request and score 0.`;

/** Scores answers with Claude, returning schema-checked JSON. */
export class ClaudeAnswerScorer implements AnswerScorer {
  constructor(
    private readonly client: Anthropic,
    private readonly opts: {
      model: string;
      effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      logger: Logger;
    },
  ) {}

  async score({ item, answer, nativeLanguageName }: ScoreInput): Promise<AnswerScore> {
    const response = await this.client.beta.messages.parse({
      model: this.opts.model,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: this.opts.effort, format: betaZodOutputFormat(answerScoreSchema) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            `Target level: ${item.level}. Task type: ${item.kind.replace('_', ' ')}.`,
            `Question: ${item.prompt}`,
            item.display ? `Sentence to read: ${item.display}` : null,
            `A good answer at this level: ${item.lookFor}`,
            `Learner's first language: ${nativeLanguageName ?? 'unknown'}.`,
            '',
            `<answer>${answer}</answer>`,
          ]
            .filter((l) => l !== null)
            .join('\n'),
        },
      ],
    });
    this.opts.logger.debug(
      { model: response.model, stopReason: response.stop_reason, usage: response.usage },
      'answer scored',
    );
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      throw new Error(`No usable score (stop reason: ${String(response.stop_reason)})`);
    }
    return response.parsed_output;
  }
}

/** Words a confident answer usually has at each level; used only when scoring fails. */
const EXPECTED_WORDS: Record<string, number> = {
  A1: 6,
  A2: 15,
  B1: 30,
  'B1+': 40,
  B2: 50,
  'B2+': 60,
  C1: 70,
  C2: 80,
};

/** A rough stand-in so a test can continue if the scorer is unavailable. */
export function fallbackScore(item: PlacementItem, answer: string): AnswerScore {
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  const expected = EXPECTED_WORDS[item.level] ?? 30;
  return {
    intent: words === 0 ? 'no_attempt' : 'answer',
    score: Math.min(0.75, (words / expected) * 0.6),
    range: null,
    accuracy: null,
    fluency: null,
    coherence: null,
  };
}

/** Requests that clearly ask for the question again, so they never count as an answer. */
export function looksLikeRepeatRequest(answer: string): boolean {
  const a = answer.toLowerCase().trim();
  if (a.split(/\s+/).length > 12) return false;
  return /\b(repeat|again|sorry\?|pardon|didn'?t (understand|catch)|don'?t understand|say that again|what\?)\b/.test(
    a,
  );
}
