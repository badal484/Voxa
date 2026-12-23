import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { Logger } from '../../lib/logger.js';
import {
  feedbackResultSchema,
  PermanentFeedbackError,
  type FeedbackAnalyzer,
  type FeedbackInput,
  type FeedbackResult,
} from './analyzer.js';

const SYSTEM_PROMPT = `You are an expert English speaking coach reviewing a spoken practice conversation between a learner and an AI coach. You choose the corrections that will help this learner most.

The transcript comes from speech recognition. Ignore punctuation, capitalisation, filler words ("um", "like"), false starts and words that look like recognition errors. Never correct something the learner may not have actually said.

Choose at most 3 corrections from the learner's turns only, ranked by how much they help:
1. Mistakes that change or hide the meaning.
2. Mistakes the learner repeats, or that are typical for speakers of their first language.
3. Phrases that are understandable but sound unnatural for the situation (too formal, too direct, a literal translation).
Skip small slips that a native speaker would not notice. Fewer, well-chosen fixes are better than many; if the learner spoke well, return fewer than 3 or none.

For each correction:
- "original": quote the learner's words exactly as they appear in the transcript, only the part that matters (one sentence at most).
- "corrected": what a fluent speaker would naturally say in this situation, changing as little as possible and matching the learner's level.
- "explanation": one or two short, kind sentences in simple English that teach the rule or the reason, so the learner can reuse it.
- "explanationNative": the same explanation written naturally in the learner's first language (keep the English example words in English). Use null if their first language is English or unknown.
- "category": grammar, vocabulary, naturalness, pronunciation (only for words recognised as clearly different words) or fluency.

"praise": one or two warm, specific sentences about something the learner did well, addressed to them as "you". Make it true and concrete, not generic.

Correction style: "gentle" means choose only the most important fixes; "strict" means include smaller but useful fixes too.

Skills: you get a list of skills (id: title). For "skillEvidence", record clear observations of the learner using, misusing or avoiding these skills, each with the learner's exact words. For each correction, set "skillId" to the skill the mistake belongs to when one fits. Use only ids from the list.

Memories: note up to 3 new, useful facts the learner told you about their life, work, goals or upcoming events (things a caring coach would bring up next time). Skip anything already known and anything sensitive.`;

function formatTranscript(input: FeedbackInput): string {
  const lines = input.transcript.map(
    (t, i) => `${i + 1}. ${t.role === 'learner' ? 'Learner' : 'Coach'}: ${t.text}`,
  );
  const l = input.learner;
  return [
    `Scenario: ${input.scenarioTitle}. Learner's task: ${input.learnerTask}`,
    `Learner: first language ${l.nativeLanguageName ?? 'unknown'}; level ${l.cefrLevel ?? 'not yet assessed'}; goal ${l.goal ?? 'general English'}; correction style ${l.correctionStyle}.`,
    '',
    '<skills>',
    ...input.skills.map((sk) => `${sk.id}: ${sk.title}`),
    '</skills>',
    '',
    '<known_facts>',
    ...(input.knownMemories.length ? input.knownMemories : ['(none)']),
    '</known_facts>',
    '',
    '<transcript>',
    ...lines,
    '</transcript>',
  ].join('\n');
}

/** Post-session analysis with Claude, returning schema-checked JSON. */
export class ClaudeFeedbackAnalyzer implements FeedbackAnalyzer {
  constructor(
    private readonly client: Anthropic,
    private readonly opts: {
      model: string;
      effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      logger: Logger;
    },
  ) {}

  async analyze(input: FeedbackInput): Promise<FeedbackResult> {
    let response;
    try {
      response = await this.client.beta.messages.parse({
        model: this.opts.model,
        max_tokens: 16_000,
        // If the model declines, the API retries on a suitable fallback model in the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: this.opts.effort,
          format: betaZodOutputFormat(feedbackResultSchema),
        },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: formatTranscript(input) }],
      });
    } catch (err) {
      // Bad key or a request the API will never accept: retrying won't help.
      if (
        err instanceof Anthropic.AuthenticationError ||
        err instanceof Anthropic.PermissionDeniedError ||
        err instanceof Anthropic.BadRequestError
      ) {
        throw new PermanentFeedbackError(`Claude request rejected: ${err.message}`);
      }
      throw err; // rate limits, overload, network: the job retries with backoff
    }

    this.opts.logger.info(
      {
        model: response.model,
        stopReason: response.stop_reason,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      'feedback analysed',
    );

    if (response.stop_reason === 'refusal') {
      throw new PermanentFeedbackError('The analysis was declined');
    }
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
      // schema_enforcement_failed, max_tokens or an empty reply: discard and let the job retry.
      throw new Error(`No usable feedback (stop reason: ${String(response.stop_reason)})`);
    }
    return response.parsed_output;
  }
}
