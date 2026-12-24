import type { AgentContext, AssessmentAnswerResponse, AssessmentItemView } from '@voxa/shared';
import { ReadableStream } from 'node:stream/web';
import type { HistoryMessage } from './claude-reply.js';

type Assessment = NonNullable<AgentContext['assessment']>;

/** Short acknowledgements spoken while the answer is scored, so the learner never hears silence. */
const ACKS = [
  'Thank you.',
  'Great, thanks.',
  'Okay, thank you.',
  'Thanks, that’s helpful.',
  'Lovely, thank you.',
];
const NEXT = ['Next one.', 'Here’s the next one.', 'Now,', 'Okay, next.'];

export const CLOSING_LINE =
  "That's everything, thank you so much! You did really well. I'm putting your results together now, and you'll see them on your screen in a moment.";
export const BEGINNER_CLOSING_LINE =
  "Thank you, that was really brave! We'll start from the very beginning, together, step by step. Your plan is ready on your screen.";

export function openingLine(a: Assessment, name: string | null, coach = 'Maya'): string {
  const hi = name ? `Hi ${name}! ` : 'Hi! ';
  return a.kind === 'checkin'
    ? `${name ? `Welcome back, ${name}! ` : 'Welcome back! '}Time for your quick check-in: a few questions so we can see how much you've improved. Ready? ${a.item.prompt}`
    : `${hi}I'm ${coach}. This is a short, relaxed chat so I can find the right level for you. There are no wrong answers, just do your best. ${a.item.prompt}`;
}

/** Everything the learner said since the coach last spoke: their answer to the current question. */
export function latestAnswer(history: readonly HistoryMessage[]): string {
  const parts: string[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]!;
    if (m.role === 'assistant') break;
    if (m.role === 'user' && m.text?.trim()) parts.unshift(m.text.trim());
  }
  return parts.join(' ');
}

function sayItem(item: AssessmentItemView, kind: 'next' | 'repeat', turn: number): string {
  if (kind === 'repeat') return `Of course. ${item.prompt}`;
  return `${NEXT[turn % NEXT.length]} ${item.prompt}`;
}

export interface AssessmentCallbacks {
  submit: (itemId: string, answer: string) => Promise<AssessmentAnswerResponse>;
  /** The question on screen changed (null when the test is over). */
  onItem: (item: AssessmentItemView | null) => void;
  onDone: (beginner: boolean) => void;
  onError: (err: unknown) => void;
}

/**
 * Runs a placement test or check-in inside the voice pipeline. Each time the learner finishes
 * speaking, the answer goes to the API for scoring; the coach acknowledges at once, then asks
 * the next question the API chose (or says goodbye when the test is done).
 */
export class AssessmentRunner {
  private item: AssessmentItemView;
  private busy = false;
  private turn = 0;
  private finished = false;

  constructor(
    assessment: Assessment,
    private readonly cb: AssessmentCallbacks,
  ) {
    this.item = assessment.item;
  }

  get current(): AssessmentItemView | null {
    return this.finished ? null : this.item;
  }

  reply(history: readonly HistoryMessage[]): ReadableStream<string> {
    const answer = latestAnswer(history);
    // A second turn while one is being scored, or after the end: say nothing.
    if (this.busy || this.finished || !answer)
      return new ReadableStream({ start: (c) => c.close() });
    this.busy = true;
    const turn = this.turn++;
    const itemId = this.item.id;
    return new ReadableStream<string>({
      start: async (controller) => {
        controller.enqueue(`${ACKS[turn % ACKS.length]} `);
        try {
          const res = await this.cb.submit(itemId, answer);
          if (res.status === 'done' || !res.item) {
            this.finished = true;
            this.cb.onItem(null);
            controller.enqueue(res.beginner ? BEGINNER_CLOSING_LINE : CLOSING_LINE);
            this.cb.onDone(res.beginner);
          } else {
            this.item = res.item;
            this.cb.onItem(res.item);
            controller.enqueue(
              sayItem(res.item, res.status === 'repeat' ? 'repeat' : 'next', turn),
            );
          }
        } catch (err) {
          this.cb.onError(err);
          controller.enqueue(`Sorry, I missed that. ${this.item.prompt}`);
        } finally {
          this.busy = false;
          controller.close();
        }
      },
    });
  }
}
