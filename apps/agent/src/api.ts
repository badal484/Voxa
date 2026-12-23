import { agentContextSchema, type AgentContext, type CompleteSessionBody } from '@voxa/shared';

/** The Voxa API's internal routes, called with the shared service key. */
export class VoxaApi {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call(path: string, init: RequestInit = {}): Promise<unknown> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Voxa API ${res.status} on ${path}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : undefined;
  }

  async context(sessionId: string): Promise<AgentContext> {
    return agentContextSchema.parse(await this.call(`/internal/v1/sessions/${sessionId}/context`));
  }

  /** Saves the transcript. Retried, because losing it loses the learner's feedback; the API ignores duplicates. */
  async complete(sessionId: string, body: CompleteSessionBody, attempts = 4): Promise<void> {
    for (let i = 1; ; i++) {
      try {
        await this.call(`/internal/v1/sessions/${sessionId}/complete`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
        return;
      } catch (err) {
        if (i >= attempts) throw err;
        await new Promise((r) => setTimeout(r, 500 * 2 ** i));
      }
    }
  }
}
