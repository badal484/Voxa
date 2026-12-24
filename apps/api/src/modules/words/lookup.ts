import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { wordInfoSchema, type WordInfo } from '@voxa/shared';
import type { Logger } from '../../lib/logger.js';

export interface WordLookupInput {
  word: string;
  /** The learner's first language in English ("Hindi"), or null. */
  languageName: string | null;
  childMode: boolean;
}

/** Explains one English word for a learner (Claude in production, a fake in tests). */
export interface WordLookup {
  lookup(input: WordLookupInput): Promise<WordInfo>;
}

export const WORD_LOOKUP_RULES = `You explain one English word to someone learning English as a second language.
- ipa: standard IPA between slashes, for the most common pronunciation.
- partOfSpeech: the most common use (noun, verb, adjective, adverb, preposition, ...).
- stress: the syllables separated by hyphens, the stressed one in capitals ("PRO-ject", "be-GIN"); one-syllable words in capitals ("CAT").
- meaning: the most common meaning in one short, simple sentence a B1 learner understands. Do not use the word itself.
- translation: the closest everyday word in the learner's first language, written in that language's usual script; null if no first language is given.
- example: one natural, everyday sentence using the word, under 15 words.
If the input is not an English word, or is offensive, explain it neutrally and briefly; for a misspelling, explain the word they most likely meant and use that spelling in "word".`;

export class ClaudeWordLookup implements WordLookup {
  constructor(
    private readonly client: Anthropic,
    private readonly opts: {
      model: string;
      effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      logger: Logger;
    },
  ) {}

  async lookup({ word, languageName, childMode }: WordLookupInput): Promise<WordInfo> {
    const response = await this.client.beta.messages.parse({
      model: this.opts.model,
      max_tokens: 2_000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: this.opts.effort, format: betaZodOutputFormat(wordInfoSchema) },
      system: WORD_LOOKUP_RULES,
      messages: [
        {
          role: 'user',
          content: [
            `Learner's first language: ${languageName ?? 'not given'}.`,
            childMode ? 'The learner is a child: keep the example child-friendly.' : null,
            `<word>${word}</word>`,
          ]
            .filter((l) => l !== null)
            .join('\n'),
        },
      ],
    });
    this.opts.logger.debug(
      { model: response.model, stopReason: response.stop_reason, usage: response.usage },
      'word looked up',
    );
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      throw new Error(`No usable word info (stop reason: ${String(response.stop_reason)})`);
    }
    return response.parsed_output;
  }
}
