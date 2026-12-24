import type Anthropic from '@anthropic-ai/sdk';
import { sessionBrief, TEXT_COACH_RULES } from '@voxa/coach';
import type { AgentContext, Scenario } from '@voxa/shared';
import type { StoredTurn } from '../../db/schema.js';
import type { Logger } from '../../lib/logger.js';

export interface TextCoachInput {
  context: AgentContext;
  scenario: Scenario;
  /** The chat so far; empty when the coach opens the chat. */
  turns: StoredTurn[];
}

/** Writes the coach's next chat message (Claude in production, a fake in tests). */
export interface TextCoach {
  reply(input: TextCoachInput): Promise<string>;
}

/** Claude's history must start with a user turn; the coach writes first. */
const OPENED = '[The learner opened the chat.]';
/** If the model declines, the chat moves on instead of showing an error. */
export const TEXT_REDIRECT_LINE = "Let's talk about something else. Tell me more about your day.";

export function toChatMessages(turns: StoredTurn[]): Anthropic.Beta.BetaMessageParam[] {
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const t of turns) {
    const role = t.role === 'learner' ? 'user' : 'assistant';
    const last = out.at(-1);
    if (last?.role === role) last.content += `\n${t.text}`;
    else out.push({ role, content: t.text });
  }
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: OPENED });
  return out;
}

export class ClaudeTextCoach implements TextCoach {
  constructor(
    private readonly client: Anthropic,
    private readonly opts: {
      model: string;
      effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
      logger: Logger;
      /** Defaults to the text-chat rules; evals pass the voice rules to test the call prompt. */
      rules?: string;
      /** 'off' mirrors the live voice agent (fast first sentence); omit to let the model decide. */
      thinking?: 'off';
    },
  ) {}

  async reply({ context, scenario, turns }: TextCoachInput): Promise<string> {
    const response = await this.client.beta.messages.create({
      model: this.opts.model,
      max_tokens: 2_000,
      // The rules are identical for everyone and the chat grows by appending: both are cached.
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: this.opts.effort },
      ...(this.opts.thinking === 'off' ? { thinking: { type: 'disabled' as const } } : {}),
      system: [
        { type: 'text', text: this.opts.rules ?? TEXT_COACH_RULES },
        { type: 'text', text: sessionBrief(context, scenario) },
      ],
      messages: toChatMessages(turns),
    });
    this.opts.logger.info(
      {
        model: response.model,
        stopReason: response.stop_reason,
        inputTokens: response.usage.input_tokens,
        cacheReadTokens: response.usage.cache_read_input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      'text coach replied',
    );
    if (response.stop_reason === 'refusal') return TEXT_REDIRECT_LINE;
    const text = response.content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('')
      .trim();
    if (!text) throw new Error(`Empty coach reply (stop reason: ${String(response.stop_reason)})`);
    return text.slice(0, 2_000);
  }
}
