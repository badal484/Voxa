import { z } from 'zod';
import { NATIVE_LANGUAGE_CODES } from './languages.js';

/** A single English word (letters, apostrophes and hyphens), as tapped in the app. */
export const wordLookupBodySchema = z
  .object({
    word: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[A-Za-z][A-Za-z'’-]*$/, 'One English word'),
  })
  .strict();
export type WordLookupBody = z.infer<typeof wordLookupBodySchema>;

export const wordInfoSchema = z.object({
  word: z.string(),
  /** IPA, e.g. "/ˈprɒdʒekt/". */
  ipa: z.string(),
  partOfSpeech: z.string(),
  /** Syllables with the stressed one in capitals, e.g. "PRO-ject". */
  stress: z.string(),
  meaning: z.string(),
  /** The word in the learner's first language (null when it is English or unknown). */
  translation: z.string().nullable(),
  example: z.string(),
});
export type WordInfo = z.infer<typeof wordInfoSchema>;

export const saveWordBodySchema = z
  .object({
    word: wordLookupBodySchema.shape.word,
    meaning: z.string().trim().min(1).max(300),
    translation: z.string().trim().max(120).nullable().optional(),
  })
  .strict();
export type SaveWordBody = z.infer<typeof saveWordBodySchema>;

export const wordLanguageSchema = z.enum(NATIVE_LANGUAGE_CODES).nullable();
