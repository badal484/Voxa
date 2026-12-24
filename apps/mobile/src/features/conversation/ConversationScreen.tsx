import { useTranscriptions } from '@livekit/components-react';
import {
  AndroidAudioTypePresets,
  AudioSession,
  LiveKitRoom,
  useLocalParticipant,
  useRoomContext,
  useVoiceAssistant,
} from '@livekit/react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  HINT_RPC_METHOD,
  sessionTitle,
  type AssessmentItemView,
  type CreateConversationResponse,
} from '@voxa/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { VoiceOrb } from '../../components/VoiceOrb';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { ApiClientError, friendlyMessage } from '../../services/api/errors';
import { MAX_CONTENT_WIDTH, palette, radii, spacing } from '../../theme';
import {
  assessmentItemFrom,
  coachIsPresent,
  formatClock,
  hintSuggestions,
  latestCaptions,
  orbModeFor,
} from './helpers';
import { ensureMicrophonePermission } from './microphone';

type Props = NativeStackScreenProps<RootStackParams, 'Conversation'>;
type Phase = 'preparing' | 'live' | 'micDenied' | 'error';

/** If the coach hasn't joined by then, something is wrong on our side (agent or speech services). */
const COACH_JOIN_TIMEOUT_MS = 20_000;

const STATE_LABEL: Record<string, string> = {
  listening: en.conversation.yourTurn,
  thinking: en.conversation.thinking,
  speaking: en.conversation.speaking,
};

export function ConversationScreen({ route, navigation }: Props) {
  const { scenarioId, assessment } = route.params;
  const kind = assessment?.kind;
  const selfRating = assessment?.selfRating;
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>('preparing');
  const [connection, setConnection] = useState<
    (CreateConversationResponse & { assessmentId?: string }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(false);

  // Each attempt (first open, or "Try again") prepares audio and asks the API for a room.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    finished.current = false;
    void (async () => {
      if (!(await ensureMicrophonePermission())) {
        if (!cancelled) setPhase('micDenied');
        return;
      }
      try {
        await AudioSession.configureAudio({
          android: {
            preferredOutputList: ['headset', 'bluetooth', 'speaker'],
            audioTypeOptions: AndroidAudioTypePresets.communication,
          },
          ios: { defaultOutput: 'speaker' },
        });
        await AudioSession.startAudioSession();
        const conn = kind
          ? await api.startAssessment(kind, selfRating)
          : await api.startConversation(scenarioId);
        if (cancelled) return;
        setConnection(conn);
        setPhase('live');
      } catch (err) {
        if (cancelled) return;
        // Today's free minutes are used up: show plans instead of an error.
        if (err instanceof ApiClientError && err.code === 'PLAN_LIMIT_REACHED') {
          navigation.replace('Paywall', { reason: 'limit' });
          return;
        }
        if (err instanceof ApiClientError && err.code === 'PARENTAL_CONSENT_REQUIRED') {
          navigation.replace('ParentConsent');
          return;
        }
        setError(friendlyMessage(err));
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
      void AudioSession.stopAudioSession();
    };
  }, [scenarioId, kind, selfRating, attempt, navigation]);

  const retry = () => {
    setPhase('preparing');
    setError(null);
    setConnection(null);
    setAttempt((a) => a + 1);
  };

  /** Any end of the call (button, network, coach left) leads to feedback; the coach saves what was said. */
  const finish = useCallback(() => {
    if (finished.current || !connection) return;
    finished.current = true;
    // Today's plan, the notebook and progress all change after a session.
    void queryClient.invalidateQueries();
    if (connection.assessmentId) {
      navigation.replace('AssessmentResult', { assessmentId: connection.assessmentId });
    } else {
      navigation.replace('Feedback', { sessionId: connection.sessionId, scenarioId });
    }
  }, [connection, navigation, scenarioId, queryClient]);

  // Stable identity: LiveCall's join timer restarts whenever this changes.
  const coachUnavailable = useCallback(() => {
    finished.current = true; // a failed start is not a finished conversation
    setError(en.conversation.coachUnavailableBody);
    setPhase('error');
  }, []);

  // Level tests are spoken only; practice conversations can continue as a text chat.
  const typeInstead = kind
    ? undefined
    : {
        label: en.textChat.typeInstead,
        onPress: () => navigation.replace('TextChat', { scenarioId }),
      };

  if (phase === 'micDenied') {
    return (
      <Notice
        title={en.conversation.micTitle}
        body={en.conversation.micBody}
        primary={{
          label: en.conversation.openSettings,
          onPress: () => void Linking.openSettings(),
        }}
        secondary={{ label: en.conversation.close, onPress: () => navigation.goBack() }}
        alt={typeInstead}
      />
    );
  }
  if (phase === 'error') {
    return (
      <Notice
        title={en.conversation.coachUnavailableTitle}
        body={error ?? en.conversation.coachUnavailableBody}
        primary={{ label: en.conversation.tryAgain, onPress: retry }}
        secondary={{ label: en.conversation.close, onPress: () => navigation.goBack() }}
        alt={typeInstead}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <Text variant="label" style={styles.scenario} center>
        {sessionTitle(kind ?? scenarioId)}
      </Text>
      {phase === 'preparing' || !connection ? (
        <View style={styles.center}>
          <VoiceOrb mode="idle" />
          <Text style={styles.status}>{en.conversation.preparing}</Text>
        </View>
      ) : (
        <LiveKitRoom
          serverUrl={connection.livekitUrl}
          token={connection.token}
          connect
          audio
          video={false}
          onDisconnected={finish}
          onMediaDeviceFailure={() => setPhase('micDenied')}
          onError={(e) => {
            setError(e.message);
            setPhase('error');
          }}
        >
          <LiveCall
            maxMinutes={connection.maxMinutes}
            onCoachUnavailable={coachUnavailable}
            assessment={!!kind}
          />
        </LiveKitRoom>
      )}
    </SafeAreaView>
  );
}

function LiveCall({
  maxMinutes,
  onCoachUnavailable,
  assessment,
}: {
  maxMinutes: number;
  onCoachUnavailable: () => void;
  assessment: boolean;
}) {
  const room = useRoomContext();
  const { state, agent, agentAttributes } = useVoiceAssistant();
  const item = assessment ? assessmentItemFrom(agentAttributes) : null;
  const transcriptions = useTranscriptions();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [elapsed, setElapsed] = useState(0);
  const present = coachIsPresent(state);
  const everPresent = useRef(false);
  useEffect(() => {
    if (present) everPresent.current = true;
  }, [present]);

  useEffect(() => {
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (!everPresent.current) {
        void room.disconnect();
        onCoachUnavailable();
      }
    }, COACH_JOIN_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [room, onCoachUnavailable]);

  const confirmEnd = useCallback(() => {
    Alert.alert(en.conversation.endConfirmTitle, en.conversation.endConfirmBody, [
      { text: en.conversation.keepTalking, style: 'cancel' },
      { text: en.conversation.end, style: 'destructive', onPress: () => void room.disconnect() },
    ]);
    return true;
  }, [room]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', confirmEnd);
    return () => sub.remove();
  }, [confirmEnd]);

  const captions = latestCaptions(transcriptions, agent?.identity);
  const remaining = maxMinutes * 60 - elapsed;
  const label = present ? (STATE_LABEL[state] ?? '') : en.conversation.waitingForCoach;

  return (
    <View style={styles.call}>
      <Text
        style={styles.timer}
        accessibilityLabel={`${formatClock(remaining)} ${en.conversation.timeLeft}`}
      >
        {formatClock(remaining)} {en.conversation.timeLeft}
      </Text>

      {item ? <TestProgress item={item} /> : null}

      <View style={styles.center}>
        <VoiceOrb mode={orbModeFor(state)} size={item?.display ? 150 : undefined} />
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {label}
        </Text>
        {!present ? <ActivityIndicator color={palette.irisLight} /> : null}
      </View>

      {item?.display ? (
        <View style={styles.readAloud} accessible accessibilityLiveRegion="polite">
          <Text variant="label" style={styles.dim}>
            {en.assessment.readAloud}
          </Text>
          <Text style={styles.readAloudText}>{item.display}</Text>
        </View>
      ) : null}

      {!assessment && present && agent ? <HintPanel agentIdentity={agent.identity} /> : null}

      <View style={styles.captions} accessibilityLiveRegion="polite">
        {captions.coach ? (
          <Text style={styles.coachCaption} numberOfLines={3}>
            {captions.coach}
          </Text>
        ) : null}
        {captions.learner ? (
          <Text style={styles.learnerCaption} numberOfLines={2}>
            {captions.learner}
          </Text>
        ) : null}
      </View>

      <View style={styles.controls}>
        <RoundButton
          label={isMicrophoneEnabled ? en.conversation.mute : en.conversation.unmute}
          onPress={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
          active={!isMicrophoneEnabled}
        >
          <Svg
            width={26}
            height={26}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2}
          >
            <Rect x={9} y={3} width={6} height={12} rx={3} />
            <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
            {!isMicrophoneEnabled ? (
              <Line x1={4} y1={4} x2={20} y2={20} strokeLinecap="round" />
            ) : null}
          </Svg>
        </RoundButton>
        <RoundButton label={en.conversation.end} onPress={confirmEnd} danger>
          <Svg
            width={26}
            height={26}
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.4}
          >
            <Path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </Svg>
        </RoundButton>
      </View>
    </View>
  );
}

function TestProgress({ item }: { item: AssessmentItemView }) {
  const fraction = Math.min(1, item.index / item.total);
  return (
    <View
      style={styles.testProgress}
      accessible
      accessibilityLabel={`${en.assessment.question} ${item.index} ${en.assessment.of} ${item.total}`}
    >
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
      </View>
      <Text variant="caption" style={styles.dim}>
        {en.assessment.question} {item.index} {en.assessment.of} {item.total}
      </Text>
    </View>
  );
}

/** "Help me answer": asks the coach for three things the learner could say now. */
function HintPanel({ agentIdentity }: { agentIdentity: string }) {
  const { localParticipant } = useLocalParticipant();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ideas, setIdeas] = useState<string[]>([]);

  const ask = async () => {
    setOpen(true);
    setLoading(true);
    try {
      const payload = await localParticipant.performRpc({
        destinationIdentity: agentIdentity,
        method: HINT_RPC_METHOD,
        payload: '',
        responseTimeout: 10_000,
      });
      setIdeas(hintSuggestions(payload));
    } catch {
      setIdeas([]);
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={en.conversation.hint}
        onPress={() => void ask()}
        style={({ pressed }) => [styles.hintButton, { opacity: pressed ? 0.8 : 1 }]}
        hitSlop={8}
      >
        <Text variant="small" style={styles.hintButtonText}>
          {en.conversation.hint}
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.hintPanel} accessibilityLiveRegion="polite">
      <View style={styles.hintHeader}>
        <Text variant="label" style={styles.dim}>
          {en.conversation.hintTitle}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en.conversation.hintClose}
          onPress={() => setOpen(false)}
          hitSlop={12}
        >
          <Text style={styles.dim}>✕</Text>
        </Pressable>
      </View>
      {loading ? (
        <Text style={styles.dim}>{en.conversation.hintLoading}</Text>
      ) : ideas.length === 0 ? (
        <Text style={styles.dim}>{en.conversation.hintNone}</Text>
      ) : (
        ideas.map((idea) => (
          <Text key={idea} style={styles.hintIdea}>
            “{idea}”
          </Text>
        ))
      )}
    </View>
  );
}

function RoundButton({
  label,
  onPress,
  children,
  danger,
  active,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <View style={styles.roundWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!active }}
        onPress={onPress}
        style={({ pressed }) => [
          styles.round,
          {
            backgroundColor: danger
              ? palette.coral
              : active
                ? palette.irisLight
                : palette.nightLine,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        {children}
      </Pressable>
      <Text variant="caption" style={styles.roundLabel}>
        {label}
      </Text>
    </View>
  );
}

function Notice({
  title,
  body,
  primary,
  secondary,
  alt,
}: {
  title: string;
  body: string;
  primary: { label: string; onPress: () => void };
  secondary: { label: string; onPress: () => void };
  /** Another way to keep practising (typing), when there is one. */
  alt?: { label: string; onPress: () => void };
}) {
  return (
    <SafeAreaView style={[styles.root, styles.notice]}>
      <VoiceOrb mode="idle" size={120} />
      <Text variant="h2" style={styles.light} center>
        {title}
      </Text>
      <Text style={styles.dim} center>
        {body}
      </Text>
      <View style={styles.noticeButtons}>
        <Button label={primary.label} onPress={primary.onPress} />
        {alt ? <Button kind="secondary" label={alt.label} onPress={alt.onPress} /> : null}
        <Button kind="ghost" label={secondary.label} onPress={secondary.onPress} />
      </View>
    </SafeAreaView>
  );
}

// The call screen is always dark, like a phone call, in both themes.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.night },
  scenario: { color: palette.irisLight, marginTop: spacing.sm },
  call: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: spacing.lg,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  timer: {
    color: palette.irisLight,
    textAlign: 'center',
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  status: { color: '#FFFFFF', fontSize: 17 },
  captions: {
    minHeight: 120,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    justifyContent: 'flex-end',
  },
  coachCaption: { color: '#FFFFFF', fontSize: 18, lineHeight: 26, textAlign: 'center' },
  learnerCaption: { color: palette.coralSoft, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xxl,
    paddingTop: spacing.lg,
  },
  roundWrap: { alignItems: 'center', gap: 6 },
  round: {
    width: 68,
    height: 68,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundLabel: { color: palette.irisLight },
  notice: { alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  noticeButtons: { alignSelf: 'stretch', gap: spacing.xs, marginTop: spacing.md },
  light: { color: '#FFFFFF' },
  dim: { color: palette.irisLight },
  testProgress: { paddingHorizontal: spacing.xl, gap: spacing.xxs, marginTop: spacing.sm },
  track: {
    height: 6,
    borderRadius: radii.pill,
    backgroundColor: palette.nightLine,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: radii.pill, backgroundColor: palette.irisLight },
  readAloud: {
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.xl,
    backgroundColor: palette.nightSurface,
    gap: spacing.xs,
  },
  readAloudText: { color: '#FFFFFF', fontSize: 20, lineHeight: 30 },
  hintButton: {
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: palette.nightLine,
  },
  hintButtonText: { color: palette.irisLight },
  hintPanel: {
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.xl,
    backgroundColor: palette.nightSurface,
    gap: spacing.xs,
  },
  hintHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hintIdea: { color: '#FFFFFF', fontSize: 16, lineHeight: 23 },
});
