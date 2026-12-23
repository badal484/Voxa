import { llm, voice } from '@livekit/agents';
import type { ReadableStream } from 'node:stream/web';
import type { HistoryMessage } from './claude-reply.js';

/**
 * The voice pipeline requires an LLM object before it will generate replies. Replies are produced
 * by CoachAgent.llmNode with the official Claude SDK, so this stand-in is never asked to chat.
 */
export class ClaudeVoiceLLM extends llm.LLM {
  constructor(private readonly modelId: string) {
    super();
  }
  label(): string {
    return 'voxa.claude';
  }
  override get model(): string {
    return this.modelId;
  }
  override get provider(): string {
    return 'anthropic';
  }
  chat(): llm.LLMStream {
    throw new Error('ClaudeVoiceLLM.chat is not used: CoachAgent.llmNode streams replies');
  }
}

export type ReplyFn = (history: HistoryMessage[]) => ReadableStream<string>;

/** The coach. Overrides the LLM step to stream from Claude with our own caching and settings. */
export class CoachAgent extends voice.Agent {
  private readonly reply: ReplyFn;

  constructor(instructions: string, reply: ReplyFn) {
    super({ instructions });
    this.reply = reply;
  }

  override async llmNode(chatCtx: llm.ChatContext): Promise<ReadableStream<string>> {
    const history: HistoryMessage[] = [];
    for (const item of chatCtx.items) {
      if (item.type === 'message') history.push({ role: item.role, text: item.textContent });
    }
    return this.reply(history);
  }
}
