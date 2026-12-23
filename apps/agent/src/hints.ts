import type Anthropic from '@anthropic-ai/sdk';
import type { ReplyOptions } from './claude-reply.js';

const HINT_RULES = `You help an English learner who is stuck in a live practice conversation with their coach. Suggest exactly 3 different things the learner could say next, in the learner's own voice, as their reply to the coach's last message.

Rules:
- Each suggestion is one natural spoken sentence, at most 15 words, at the learner's level (simpler for beginners).
- Make them genuinely different: for example a short answer, a fuller answer and a question back.
- Use details the learner already shared when they fit; otherwise keep them general.
- Output only the 3 sentences, one per line. No numbering, quotes, bullets or explanations.`;

/** "1. Hello there" / "- Hello" / "“Hello”" → "Hello there"; keeps at most 3 usable lines. */
export function parseSuggestions(text: string): string[] {
  return text
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^(\d+[.)]|[-*•])\s*/, '')
        .replace(/^["“'](.*)["”']$/, '$1')
        .trim(),
    )
    .filter((l) => l.length >= 2 && l.length <= 160)
    .slice(0, 3);
}

export type CreateMessage = (
  params: Anthropic.MessageCreateParamsNonStreaming,
) => Promise<Anthropic.Message>;

/** Asks Claude for three replies the learner could give right now. */
export async function suggestReplies(
  create: CreateMessage,
  messages: Anthropic.MessageParam[],
  opts: Pick<ReplyOptions, 'model' | 'effort' | 'thinking' | 'brief'>,
): Promise<string[]> {
  const ask = '[The learner tapped "Help me answer". Suggest 3 replies they could say now.]';
  const last = messages.at(-1);
  const withAsk: Anthropic.MessageParam[] =
    last?.role === 'user'
      ? [...messages.slice(0, -1), { role: 'user', content: `${String(last.content)}\n${ask}` }]
      : [...messages, { role: 'user', content: ask }];
  const response = await create({
    model: opts.model,
    max_tokens: 300,
    system: [
      { type: 'text', text: HINT_RULES },
      { type: 'text', text: `About this conversation:\n${opts.brief}` },
    ],
    thinking: opts.thinking === 'off' ? { type: 'disabled' } : { type: 'adaptive' },
    output_config: { effort: opts.effort },
    messages: withAsk,
  });
  if (response.stop_reason === 'refusal') return [];
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  return parseSuggestions(text);
}
