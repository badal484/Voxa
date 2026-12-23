import type Anthropic from '@anthropic-ai/sdk';
import { ReadableStream } from 'node:stream/web';

export interface HistoryMessage {
  role: string;
  text: string | undefined;
}

/** The learner joined: Claude's history must start with a user turn, and the coach speaks first. */
const JOINED = '[The learner has joined the call.]';

/** Converts the voice session's chat history into Claude messages (user/assistant, alternating). */
export function toClaudeMessages(history: HistoryMessage[]): Anthropic.MessageParam[] {
  const out: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of history) {
    if (m.role !== 'user' && m.role !== 'assistant') continue; // instructions travel in `system`
    const text = m.text?.trim();
    if (!text) continue;
    const last = out.at(-1);
    if (last?.role === m.role) last.content += `\n${text}`;
    else out.push({ role: m.role, content: text });
  }
  if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: JOINED });
  return out;
}

export interface ReplyStream extends AsyncIterable<Anthropic.MessageStreamEvent> {
  finalMessage(): Promise<Anthropic.Message>;
  abort(): void;
}
export type OpenReplyStream = (params: Anthropic.MessageStreamParams) => ReplyStream;

export interface ReplyOptions {
  model: string;
  maxTokens: number;
  effort: 'low' | 'medium' | 'high';
  thinking: 'off' | 'adaptive';
  /** Stable rules (cached) and the per-session brief. */
  rules: string;
  brief: string;
}

export const RECOVERY_LINE =
  'Sorry, I lost my train of thought for a second. Could you say that again?';
export const REDIRECT_LINE = "Let's talk about something else. Tell me more about your day.";

export function buildReplyParams(
  messages: Anthropic.MessageParam[],
  opts: ReplyOptions,
): Anthropic.MessageStreamParams {
  return {
    model: opts.model,
    max_tokens: opts.maxTokens,
    // Caches the conversation so far; each turn re-reads it at a fraction of the cost and latency.
    cache_control: { type: 'ephemeral' },
    system: [
      { type: 'text', text: opts.rules },
      { type: 'text', text: opts.brief },
    ],
    // Live voice needs the first sentence fast: no extended reasoning, lowest effort by default.
    thinking: opts.thinking === 'off' ? { type: 'disabled' } : { type: 'adaptive' },
    output_config: { effort: opts.effort },
    messages,
  };
}

/**
 * Streams the coach's reply as text chunks for TTS. Cancelling the stream (the learner
 * interrupted) aborts the request. Errors become a short spoken line instead of silence.
 */
export function streamReply(
  open: OpenReplyStream,
  messages: Anthropic.MessageParam[],
  opts: ReplyOptions,
  onError: (err: unknown) => void = () => {},
): ReadableStream<string> {
  let stream: ReplyStream | undefined;
  let cancelled = false;
  return new ReadableStream<string>({
    async start(controller) {
      let spoke = false;
      try {
        stream = open(buildReplyParams(messages, opts));
        for await (const event of stream) {
          if (cancelled) return;
          if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta' &&
            event.delta.text
          ) {
            spoke = true;
            controller.enqueue(event.delta.text);
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === 'refusal' && !spoke) controller.enqueue(REDIRECT_LINE);
      } catch (err) {
        if (cancelled) return;
        onError(err);
        if (!spoke) controller.enqueue(RECOVERY_LINE);
      }
      if (!cancelled) controller.close();
    },
    cancel() {
      cancelled = true;
      stream?.abort();
    },
  });
}
