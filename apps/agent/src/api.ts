import {
  agentContextSchema,
  assessmentAnswerResponseSchema,
  type AgentContext,
  type AssessmentAnswerBody,
  type AssessmentAnswerResponse,
  type CompleteSessionBody,
} from '@voxa/shared';

/** The Voxa API's internal routes, called with the shared service key. */
export class VoxaApi {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async call(path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<unknown> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Voxa API ${res.status} on ${path}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : undefined;
  }

  async context(sessionId: string): Promise<AgentContext> {
    return agentContextSchema.parse(await this.call(`/internal/v1/sessions/${sessionId}/context`));
  }

  /**
   * Sends one spoken answer in a placement test or check-in and gets what to ask next. Scoring
   * can take a few seconds. Retrying is safe: the API answers a repeated item with its state.
   */
  async answer(
    assessmentId: string,
    body: AssessmentAnswerBody,
  ): Promise<AssessmentAnswerResponse> {
    for (let i = 1; ; i++) {
      try {
        return assessmentAnswerResponseSchema.parse(
          await this.call(
            `/internal/v1/assessments/${assessmentId}/answers`,
            { method: 'POST', body: JSON.stringify(body) },
            25_000,
          ),
        );
      } catch (err) {
        if (i >= 2) throw err;
        await new Promise((r) => setTimeout(r, 400));
      }
    }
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
