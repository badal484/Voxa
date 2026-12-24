import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { StoredTurn } from '../src/db/schema.js';

const verdictSchema = z.object({
  reason: z.string().describe('One or two sentences on why, quoting the reply where it helps.'),
  pass: z.boolean().describe('true only if the reply clearly meets the criterion.'),
});
export type Verdict = z.infer<typeof verdictSchema>;

const SYSTEM = `You grade one reply from an English-speaking coach against one criterion. Be strict and literal: pass only when the reply clearly meets the criterion. Judge the coach's reply, not the learner.`;

/** A Claude judge for behaviours rules can't check (tone, safety, simplifying). */
export class ClaudeJudge {
  constructor(
    private readonly client: Anthropic,
    private readonly model: string,
  ) {}

  async judge(criterion: string, turns: StoredTurn[], reply: string): Promise<Verdict> {
    const conversation = turns
      .map((t) => `${t.role === 'coach' ? 'Coach' : 'Learner'}: ${t.text}`)
      .join('\n');
    const response = await this.client.beta.messages.parse({
      model: this.model,
      max_tokens: 4_000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(verdictSchema) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `<conversation>\n${conversation}\n</conversation>\n\n<reply>\n${reply}\n</reply>\n\n<criterion>\n${criterion}\n</criterion>`,
        },
      ],
    });
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      return { pass: false, reason: `No verdict (stop reason: ${String(response.stop_reason)})` };
    }
    return response.parsed_output;
  }
}
