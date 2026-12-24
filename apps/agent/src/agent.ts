import Anthropic from '@anthropic-ai/sdk';
import { defineAgent, inference, voice, type JobContext, type JobProcess } from '@livekit/agents';
import * as cartesia from '@livekit/agents-plugin-cartesia';
import * as deepgram from '@livekit/agents-plugin-deepgram';
import * as silero from '@livekit/agents-plugin-silero';
import {
  ASSESSMENT_ATTRIBUTE,
  COACH_PROFILES,
  findScenario,
  HINT_RPC_METHOD,
  scenarioForCoach,
} from '@voxa/shared';
import { pino } from 'pino';
import { VoxaApi } from './api.js';
import { AssessmentRunner, openingLine } from './assessment.js';
import { streamReply, toClaudeMessages } from './claude-reply.js';
import { ClaudeVoiceLLM, CoachAgent } from './coach-agent.js';
import { loadConfig, voiceFor } from './config.js';
import { suggestReplies } from './hints.js';
import { COACH_RULES, sessionBrief } from '@voxa/coach';
import { endReasonFor, TranscriptRecorder } from './transcript.js';

const logger = pino({ name: 'voxa-agent', level: process.env.LOG_LEVEL ?? 'info' });

/** Seconds before the limit when the coach starts wrapping up, and grace for the goodbye. */
const WRAP_UP_LEAD_SECONDS = 45;
const GOODBYE_GRACE_MS = 25_000;
const AWAY_GRACE_MS = 40_000;
/** After the last test question, time for the closing words before leaving. */
const ASSESSMENT_GOODBYE_MS = 12_000;

export default defineAgent({
  // Loaded once per worker process, before jobs arrive.
  prewarm: async (proc: JobProcess) => {
    proc.userData.vad = await silero.VAD.load();
  },

  entry: async (ctx: JobContext) => {
    const config = loadConfig();
    const api = new VoxaApi(config.VOXA_API_URL, config.AGENT_INTERNAL_API_KEY);

    const sessionId = (() => {
      try {
        return (JSON.parse(ctx.job.metadata || '{}') as { sessionId?: string }).sessionId;
      } catch {
        return undefined;
      }
    })();
    const log = logger.child({ sessionId, room: ctx.job.room?.name });
    if (!sessionId) {
      log.error('job has no session id; leaving');
      return;
    }

    const context = await api.context(sessionId);
    const coach = COACH_PROFILES[context.learner.coach];
    const found = findScenario(context.scenarioId);
    const scenario = found ? scenarioForCoach(found, coach.name) : undefined;
    const assessment = context.assessment;
    if (!scenario && !assessment) {
      log.error({ scenarioId: context.scenarioId }, 'unknown scenario; leaving');
      return;
    }

    await ctx.connect();
    const recorder = new TranscriptRecorder();
    const flags = { timeLimit: false, idle: false, error: false };
    let hintsUsed = 0;

    // Report the transcript exactly once, however the session ends.
    let finished: Promise<void> | undefined;
    const finish = (closeReason: string) =>
      (finished ??= api
        .complete(sessionId, {
          endedReason: endReasonFor(closeReason, flags),
          transcript: recorder.toJSON(),
          startedAt: recorder.startedAt.toISOString(),
          endedAt: new Date().toISOString(),
          hintsUsed,
        })
        .then(() => log.info({ turns: recorder.toJSON().length, closeReason }, 'session reported'))
        .catch((err) => log.error({ err }, 'failed to report session')));
    ctx.addShutdownCallback(() => finish('job_shutdown'));

    const claude = new Anthropic();
    const brief = scenario ? sessionBrief(context, scenario) : '';
    const replyOptions = {
      model: config.LIVE_MODEL,
      maxTokens: config.LIVE_MAX_TOKENS,
      effort: config.LIVE_EFFORT,
      thinking: config.LIVE_THINKING,
      rules: COACH_RULES,
      brief,
    };

    // Shows the current test question on the learner's screen.
    const showItem = (item: unknown) =>
      ctx.room.localParticipant
        ?.setAttributes({ [ASSESSMENT_ATTRIBUTE]: item ? JSON.stringify(item) : '' })
        .catch((err: unknown) => log.warn({ err }, 'could not publish test question'));

    // Placement tests and check-ins are scripted by the API's adaptive engine, not by Claude.
    const runner = assessment
      ? new AssessmentRunner(assessment, {
          submit: (itemId, answer) => api.answer(assessment.id, { itemId, answer }),
          onItem: (item) => void showItem(item),
          onDone: () =>
            setTimeout(() => ctx.shutdown('assessment complete'), ASSESSMENT_GOODBYE_MS),
          onError: (err) => log.warn({ err }, 'could not submit answer'),
        })
      : null;

    const agent = new CoachAgent(`${COACH_RULES}\n\n${brief}`, (history) =>
      runner
        ? runner.reply(history)
        : streamReply(
            (params) => claude.messages.stream(params),
            toClaudeMessages(history),
            replyOptions,
            (err) => log.warn({ err }, 'live reply failed'),
          ),
    );

    const session = new voice.AgentSession({
      vad: ctx.proc.userData.vad as silero.VAD,
      stt: new deepgram.STT({
        model: 'nova-3',
        language: 'en',
        // Help recognition with the words this learner is likely to say.
        keyterm: [context.learner.jobTitle, context.learner.displayName].filter(
          (k): k is string => !!k,
        ),
      }),
      llm: new ClaudeVoiceLLM(config.LIVE_MODEL),
      tts: new cartesia.TTS({
        model: config.CARTESIA_MODEL,
        ...(voiceFor(config, context.learner.coach)
          ? { voice: voiceFor(config, context.learner.coach) }
          : {}),
      }),
      turnHandling: {
        // Listens to the audio itself (pauses, intonation), not just the words, to tell
        // "thinking pause" from "finished". Cloud model with a local fallback.
        turnDetection: new inference.TurnDetector(),
        // Learners pause to find words: wait longer before deciding they have finished.
        // In a test, give a little more thinking time before deciding the answer is over.
        endpointing: { mode: 'dynamic', minDelay: assessment ? 1000 : 700, maxDelay: 5000 },
        // "Mm-hmm" while the coach talks should not stop it.
        interruption: { minWords: 2 },
      },
      userAwayTimeout: 30,
    });

    session.on(voice.AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      if (ev.item.type === 'message')
        recorder.add(ev.item.role, ev.item.textContent, ev.item.interrupted);
    });
    session.on(voice.AgentSessionEventTypes.MetricsCollected, (ev) =>
      log.debug({ metrics: ev.metrics }, 'metrics'),
    );
    session.on(voice.AgentSessionEventTypes.Error, (ev) =>
      log.warn({ err: ev.error }, 'session error'),
    );
    session.on(voice.AgentSessionEventTypes.Close, (ev) => {
      if (ev.error) flags.error = true;
      void finish(String(ev.reason));
    });

    // Silence: check in once, then end the call if the learner has gone.
    let awayTimer: NodeJS.Timeout | undefined;
    session.on(voice.AgentSessionEventTypes.UserStateChanged, (ev) => {
      clearTimeout(awayTimer);
      if (ev.newState !== 'away') return;
      session.generateReply({
        instructions:
          'The learner has been quiet for a while. Gently check if they are still there.',
      });
      awayTimer = setTimeout(() => {
        flags.idle = true;
        ctx.shutdown('learner idle');
      }, AWAY_GRACE_MS);
    });

    // Time limit: wrap up warmly, then close.
    const wrapUp = setTimeout(
      () => {
        flags.timeLimit = true;
        session.generateReply({
          instructions:
            'Time is almost up. In one or two sentences, warmly wrap up, praise one thing they did well, and say goodbye.',
        });
        setTimeout(() => ctx.shutdown('time limit'), GOODBYE_GRACE_MS);
      },
      Math.max(30, context.maxMinutes * 60 - WRAP_UP_LEAD_SECONDS) * 1000,
    );
    ctx.addShutdownCallback(async () => {
      clearTimeout(wrapUp);
      clearTimeout(awayTimer);
    });

    await session.start({ agent, room: ctx.room });

    if (!runner) {
      // "Help me answer": the app asks for three replies the learner could say right now.
      ctx.room.localParticipant?.registerRpcMethod(HINT_RPC_METHOD, async () => {
        hintsUsed++;
        try {
          const history = recorder.toJSON().map((t) => ({
            role: t.role === 'coach' ? 'assistant' : 'user',
            text: t.text,
          }));
          const suggestions = await suggestReplies(
            (params) => claude.messages.create(params),
            toClaudeMessages(history),
            replyOptions,
          );
          return JSON.stringify({ suggestions });
        } catch (err) {
          log.warn({ err }, 'hint failed');
          return JSON.stringify({ suggestions: [] });
        }
      });
    }

    if (assessment) {
      void showItem(assessment.item);
      log.info({ assessment: assessment.kind }, 'coach joined for a test');
      session.say(openingLine(assessment, context.learner.displayName, coach.name));
    } else if (scenario) {
      log.info({ scenario: scenario.id }, 'coach joined');
      session.say(scenario.openingLine);
    }
  },
});
