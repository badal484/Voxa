import {
  ASSESSMENT_KINDS,
  findScenario,
  isChild,
  isMinor,
  type AgentContext,
  type CompleteSessionBody,
  type ConversationDetail,
  type ConversationSummary,
  type CreateConversationResponse,
  type TextConversation,
  coachSchema,
} from '@voxa/shared';
import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { Deps } from '../../container.js';
import {
  conversationSessions,
  corrections,
  learnerProfiles,
  type ConversationSessionRow,
} from '../../db/schema.js';
import { createRoomToken, ROOM_TOKEN_TTL_SECONDS } from '../../infra/livekit.js';
import type { BillingService } from '../billing/billing.service.js';
import type { LearningService } from '../learning/learning.service.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { TextCoach } from './text-coach.js';
import { cleanTranscript, hasEnoughSpeech, transcriptStats } from './transcript.js';

/** A text chat is long enough at this many learner messages. */
export const TEXT_MAX_LEARNER_TURNS = 60;
/** A text chat nobody wrote in for this long is closed (and gets feedback if long enough). */
export const TEXT_IDLE_MINUTES = 20;

type ServiceDeps = Pick<Deps, 'db' | 'env' | 'now' | 'enqueueFeedback'> & {
  textCoach?: TextCoach;
};

function toSummary(s: ConversationSessionRow): ConversationSummary {
  return {
    id: s.id,
    scenarioId: s.scenarioId,
    mode: s.mode,
    status: s.status,
    feedbackStatus: s.feedbackStatus,
    startedAt: s.startedAt?.toISOString() ?? null,
    endedAt: s.endedAt?.toISOString() ?? null,
    durationSeconds: s.durationSeconds,
    createdAt: s.createdAt.toISOString(),
  };
}

/** How assessments plug into sessions (implemented by AssessmentsService). */
export interface AssessmentHooks {
  contextFor(sessionId: string): Promise<AgentContext['assessment']>;
  onSessionEnded(sessionId: string): Promise<void>;
}

export class ConversationsService {
  private assessments: AssessmentHooks | null = null;

  constructor(
    private readonly deps: ServiceDeps,
    private readonly learning: Pick<LearningService, 'coachContext'>,
    private readonly billing: Pick<BillingService, 'allowance'>,
  ) {}

  useAssessments(hooks: AssessmentHooks) {
    this.assessments = hooks;
  }

  /** Creates a conversation and a LiveKit token; joining the room dispatches the coach. */
  async create(userId: string, scenarioId: string): Promise<CreateConversationResponse> {
    if (!findScenario(scenarioId)) {
      throw new AppError('NOT_FOUND', 'That conversation is not available');
    }
    return this.openSession(userId, scenarioId);
  }

  /** Any voice session (a conversation, or a placement test or check-in). */
  async openSession(userId: string, scenarioId: string): Promise<CreateConversationResponse> {
    const { db, env, now } = this.deps;
    const { profile, maxMinutes } = await this.prepare(userId, scenarioId);

    const id = newId();
    const roomName = `conv_${id}`;
    await db
      .insert(conversationSessions)
      .values({ id, userId, scenarioId, roomName, maxMinutes, createdAt: now() });

    const token = await createRoomToken(env, {
      sessionId: id,
      roomName,
      userId,
      displayName: profile.displayName,
    });
    return {
      sessionId: id,
      livekitUrl: env.LIVEKIT_URL,
      token,
      tokenExpiresAt: new Date(now().getTime() + ROOM_TOKEN_TTL_SECONDS * 1000).toISOString(),
      maxMinutes,
    };
  }

  /** Checks shared by voice and text: profile done, daily limits, plan minutes. */
  private async prepare(userId: string, scenarioId: string) {
    const { db, env, now } = this.deps;

    const [profile] = await db
      .select()
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId));
    if (!profile?.onboardingCompletedAt) {
      throw new AppError(
        'FORBIDDEN',
        'Finish setting up your profile before your first conversation',
      );
    }

    const dayStart = new Date(now());
    dayStart.setUTCHours(0, 0, 0, 0);
    const [{ count } = { count: 0 }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(conversationSessions)
      .where(
        and(eq(conversationSessions.userId, userId), gte(conversationSessions.createdAt, dayStart)),
      );
    if (count >= env.CONVERSATIONS_PER_DAY) {
      throw new AppError(
        'RATE_LIMITED',
        "You've reached today's conversation limit. See you tomorrow!",
      );
    }

    // Practice conversations use the plan's daily allowance; level tests are always free.
    const isTest = (ASSESSMENT_KINDS as readonly string[]).includes(scenarioId);
    const maxMinutes = isTest
      ? env.CONVERSATION_MAX_MINUTES
      : Math.min(env.CONVERSATION_MAX_MINUTES, (await this.billing.allowance(userId)).minutes);

    // A learner talks in one room at a time: close any session that never started.
    await db
      .update(conversationSessions)
      .set({ status: 'abandoned', feedbackStatus: 'skipped' })
      .where(
        and(eq(conversationSessions.userId, userId), eq(conversationSessions.status, 'created')),
      );
    return { profile, maxMinutes };
  }

  // ---- Text chat: the same coach, typed, for when the learner can't speak ----

  private textCoach(): TextCoach {
    if (!this.deps.textCoach)
      throw new AppError('SERVICE_UNAVAILABLE', 'Text chat is not available');
    return this.deps.textCoach;
  }

  private toText(s: ConversationSessionRow): TextConversation {
    const started = s.startedAt ?? s.createdAt;
    const minutes = s.maxMinutes ?? this.deps.env.CONVERSATION_MAX_MINUTES;
    return {
      sessionId: s.id,
      status: s.status,
      maxMinutes: minutes,
      endsAt: new Date(started.getTime() + minutes * 60_000).toISOString(),
      turns: s.transcript ?? [],
    };
  }

  /** Opens a text chat; the coach writes the first message. */
  async openText(userId: string, scenarioId: string): Promise<TextConversation> {
    const { db, now } = this.deps;
    const scenario = findScenario(scenarioId);
    if (!scenario) throw new AppError('NOT_FOUND', 'That conversation is not available');
    const coach = this.textCoach();
    const { maxMinutes } = await this.prepare(userId, scenarioId);
    const id = newId();
    const startedAt = now();
    await db.insert(conversationSessions).values({
      id,
      userId,
      scenarioId,
      mode: 'text',
      roomName: `text_${id}`,
      maxMinutes,
      createdAt: startedAt,
    });
    const context = await this.agentContext(id); // marks it active
    let opener: string;
    try {
      opener = await coach.reply({ context, scenario, turns: [] });
    } catch {
      await db
        .update(conversationSessions)
        .set({ status: 'failed', feedbackStatus: 'skipped', endedReason: 'agent_error' })
        .where(eq(conversationSessions.id, id));
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        "The coach can't chat right now. Please try again.",
      );
    }
    const [row] = await db
      .update(conversationSessions)
      .set({ transcript: [{ role: 'coach', text: opener, atMs: 0 }] })
      .where(eq(conversationSessions.id, id))
      .returning();
    return this.toText(row!);
  }

  private async ownText(userId: string, sessionId: string): Promise<ConversationSessionRow> {
    const [s] = await this.deps.db
      .select()
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.id, sessionId),
          eq(conversationSessions.userId, userId),
          eq(conversationSessions.mode, 'text'),
        ),
      );
    if (!s) throw new AppError('NOT_FOUND', 'Conversation not found');
    return s;
  }

  /**
   * The learner's message and the coach's reply, saved together. Two messages at once can't
   * both land: the save only succeeds if nobody else changed the chat meanwhile.
   */
  async sendText(userId: string, sessionId: string, text: string): Promise<TextConversation> {
    const { db, now } = this.deps;
    const s = await this.ownText(userId, sessionId);
    if (s.status !== 'active') throw new AppError('CONFLICT', 'This chat has ended');
    const view = this.toText(s);
    if (now() >= new Date(view.endsAt)) {
      await this.complete(s.id, this.completion(s, 'time_limit'));
      throw new AppError('CONFLICT', "Time's up for this chat. Your feedback is on its way.");
    }
    const turns = s.transcript ?? [];
    if (turns.filter((t) => t.role === 'learner').length >= TEXT_MAX_LEARNER_TURNS) {
      throw new AppError('CONFLICT', 'This chat is long enough. End it to see your feedback.');
    }
    const started = (s.startedAt ?? s.createdAt).getTime();
    const withLearner = [
      ...turns,
      { role: 'learner' as const, text, atMs: now().getTime() - started },
    ];
    const scenario = findScenario(s.scenarioId)!;
    let reply: string;
    try {
      reply = await this.textCoach().reply({
        context: await this.agentContext(s.id),
        scenario,
        turns: withLearner,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('SERVICE_UNAVAILABLE', "The coach didn't answer. Please send it again.");
    }
    const next = [
      ...withLearner,
      { role: 'coach' as const, text: reply, atMs: now().getTime() - started },
    ];
    const [row] = await db
      .update(conversationSessions)
      .set({ transcript: next })
      .where(
        and(
          eq(conversationSessions.id, s.id),
          eq(conversationSessions.status, 'active'),
          sql`coalesce(jsonb_array_length(${conversationSessions.transcript}), 0) = ${turns.length}`,
        ),
      )
      .returning();
    if (!row) throw new AppError('CONFLICT', 'Send one message at a time');
    return this.toText(row);
  }

  /** The learner ends the chat: feedback is prepared like after a call. */
  async endText(userId: string, sessionId: string): Promise<{ queued: boolean }> {
    const s = await this.ownText(userId, sessionId);
    return this.complete(s.id, this.completion(s, 'learner_ended'));
  }

  async getText(userId: string, sessionId: string): Promise<TextConversation> {
    return this.toText(await this.ownText(userId, sessionId));
  }

  private completion(
    s: ConversationSessionRow,
    endedReason: CompleteSessionBody['endedReason'],
  ): CompleteSessionBody {
    const turns = s.transcript ?? [];
    const started = s.startedAt ?? s.createdAt;
    const lastAt = turns.at(-1)?.atMs ?? 0;
    return {
      endedReason,
      transcript: turns,
      startedAt: started.toISOString(),
      endedAt: new Date(started.getTime() + lastAt).toISOString(),
    };
  }

  /** Worker: closes text chats nobody wrote in for a while (or past their time). */
  async closeIdleText(): Promise<number> {
    const { db, now } = this.deps;
    const idleSince = new Date(now().getTime() - TEXT_IDLE_MINUTES * 60_000);
    const rows = await db
      .select()
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.mode, 'text'),
          eq(conversationSessions.status, 'active'),
          lt(conversationSessions.updatedAt, idleSince),
        ),
      )
      .limit(500);
    for (const s of rows) await this.complete(s.id, this.completion(s, 'idle'));
    return rows.length;
  }

  async list(userId: string, limit: number): Promise<ConversationSummary[]> {
    const rows = await this.deps.db
      .select()
      .from(conversationSessions)
      .where(
        and(
          eq(conversationSessions.userId, userId),
          inArray(conversationSessions.status, ['active', 'completed', 'failed']),
        ),
      )
      .orderBy(desc(conversationSessions.createdAt))
      .limit(limit);
    return rows.map(toSummary);
  }

  async get(userId: string, sessionId: string): Promise<ConversationDetail> {
    const { db } = this.deps;
    const [s] = await db
      .select()
      .from(conversationSessions)
      .where(and(eq(conversationSessions.id, sessionId), eq(conversationSessions.userId, userId)));
    if (!s) throw new AppError('NOT_FOUND', 'Conversation not found');
    const fixes =
      s.feedbackStatus === 'ready'
        ? await db
            .select()
            .from(corrections)
            .where(eq(corrections.sessionId, s.id))
            .orderBy(asc(corrections.position))
        : [];
    return {
      ...toSummary(s),
      praise: s.praise,
      transcript: s.transcript ?? [],
      stats: s.stats ? { ...s.stats, talkShare: s.stats.talkShare ?? null } : null,
      corrections: fixes.map((c) => ({
        id: c.id,
        position: c.position,
        category: c.category,
        original: c.original,
        corrected: c.corrected,
        explanation: c.explanation,
        explanationNative: c.explanationNative,
      })),
    };
  }

  // ---- Called by the voice agent ----

  private async requireSession(sessionId: string): Promise<ConversationSessionRow> {
    const [s] = await this.deps.db
      .select()
      .from(conversationSessions)
      .where(eq(conversationSessions.id, sessionId));
    if (!s) throw new AppError('NOT_FOUND', 'Session not found');
    return s;
  }

  /** What the coach needs to personalise the conversation. Marks the session active. */
  async agentContext(sessionId: string): Promise<AgentContext> {
    const { db, env, now } = this.deps;
    const s = await this.requireSession(sessionId);
    if (s.status !== 'created' && s.status !== 'active') {
      throw new AppError('CONFLICT', 'Session has already ended');
    }
    if (s.status === 'created') {
      await db
        .update(conversationSessions)
        .set({ status: 'active', startedAt: now() })
        .where(
          and(eq(conversationSessions.id, sessionId), eq(conversationSessions.status, 'created')),
        );
    }
    const [profile] = await db
      .select()
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, s.userId));
    const recent = await db
      .select({ original: corrections.original, corrected: corrections.corrected })
      .from(corrections)
      .where(eq(corrections.userId, s.userId))
      .orderBy(desc(corrections.createdAt))
      .limit(5);
    const [extras, assessment] = await Promise.all([
      this.learning.coachContext(s.userId, s.scenarioId),
      this.assessments?.contextFor(s.id) ?? Promise.resolve(null),
    ]);
    return {
      sessionId: s.id,
      scenarioId: s.scenarioId,
      maxMinutes: s.maxMinutes ?? env.CONVERSATION_MAX_MINUTES,
      learner: {
        displayName: profile?.displayName ?? null,
        nativeLanguage: profile?.nativeLanguage ?? null,
        goal: profile?.goal ?? null,
        jobTitle: profile?.jobTitle ?? null,
        cefrLevel: profile?.cefrLevel ?? null,
        correctionStyle: profile?.correctionStyle ?? 'balanced',
        teenMode: isMinor(profile?.ageBand),
        childMode: isChild(profile?.ageBand),
        coach: coachSchema.catch('maya').parse(profile?.coach),
      },
      recentCorrections: recent,
      focusSkills: extras.focusSkills,
      memories: extras.memories,
      assessment,
    };
  }

  /**
   * Saves the transcript and queues feedback. Safe to call twice: the second call is ignored,
   * so an agent retry after a timeout can't create duplicate feedback.
   */
  async complete(
    sessionId: string,
    body: CompleteSessionBody,
    requestId?: string,
  ): Promise<{ queued: boolean }> {
    const { db, now } = this.deps;
    const s = await this.requireSession(sessionId);
    if (s.status !== 'created' && s.status !== 'active') return { queued: false };

    const startedAt = s.startedAt ?? new Date(body.startedAt);
    const endedAt = new Date(body.endedAt);
    const durationSeconds = Math.max(
      0,
      Math.round((endedAt.getTime() - startedAt.getTime()) / 1000),
    );
    const transcript = cleanTranscript(body.transcript);
    // Typing speed says nothing about speaking: text chats get no words-per-minute.
    const stats = transcriptStats(transcript, s.mode === 'text' ? null : durationSeconds);
    const enough = hasEnoughSpeech(stats);
    const failed = body.endedReason === 'agent_error' && !enough;

    const updated = await db
      .update(conversationSessions)
      .set({
        status: failed ? 'failed' : 'completed',
        startedAt,
        endedAt: endedAt > now() ? now() : endedAt,
        durationSeconds,
        endedReason: body.endedReason,
        transcript,
        stats,
        feedbackStatus: enough ? 'pending' : 'skipped',
        hintsUsed: body.hintsUsed ?? 0,
      })
      .where(
        and(
          eq(conversationSessions.id, sessionId),
          inArray(conversationSessions.status, ['created', 'active']),
        ),
      )
      .returning({ id: conversationSessions.id });

    if (updated.length === 0) return { queued: false };
    // A test cut short still gives a result if enough was answered.
    await this.assessments?.onSessionEnded(sessionId);
    if (!enough) return { queued: false };
    await this.deps.enqueueFeedback(sessionId, requestId);
    return { queued: true };
  }

  /** The learner's "How confident did you feel?" after a session. */
  async rate(userId: string, sessionId: string, confidence: number): Promise<void> {
    const updated = await this.deps.db
      .update(conversationSessions)
      .set({ confidenceRating: confidence })
      .where(
        and(
          eq(conversationSessions.id, sessionId),
          eq(conversationSessions.userId, userId),
          inArray(conversationSessions.status, ['completed', 'failed']),
        ),
      )
      .returning({ id: conversationSessions.id });
    if (updated.length === 0) throw new AppError('NOT_FOUND', 'Conversation not found');
  }
}
