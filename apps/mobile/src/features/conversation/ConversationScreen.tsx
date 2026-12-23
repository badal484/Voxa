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
import { findScenario, type CreateConversationResponse } from '@voxa/shared';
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
import { friendlyMessage } from '../../services/api/errors';
import { palette, radii, spacing } from '../../theme';
import { coachIsPresent, formatClock, latestCaptions, orbModeFor } from './helpers';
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
  const { scenarioId } = route.params;
  const scenario = findScenario(scenarioId);
  const [phase, setPhase] = useState<Phase>('preparing');
  const [connection, setConnection] = useState<CreateConversationResponse | null>(null);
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
        const conn = await api.startConversation(scenarioId);
        if (cancelled) return;
        setConnection(conn);
        setPhase('live');
      } catch (err) {
        if (cancelled) return;
        setError(friendlyMessage(err));
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
      void AudioSession.stopAudioSession();
    };
  }, [scenarioId, attempt]);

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
    navigation.replace('Feedback', { sessionId: connection.sessionId, scenarioId });
  }, [connection, navigation, scenarioId]);

  // Stable identity: LiveCall's join timer restarts whenever this changes.
  const coachUnavailable = useCallback(() => {
    finished.current = true; // a failed start is not a finished conversation
    setError(en.conversation.coachUnavailableBody);
    setPhase('error');
  }, []);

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
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <Text variant="label" style={styles.scenario} center>
        {scenario?.title ?? ''}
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
          <LiveCall maxMinutes={connection.maxMinutes} onCoachUnavailable={coachUnavailable} />
        </LiveKitRoom>
      )}
    </SafeAreaView>
  );
}

function LiveCall({
  maxMinutes,
  onCoachUnavailable,
}: {
  maxMinutes: number;
  onCoachUnavailable: () => void;
}) {
  const room = useRoomContext();
  const { state, agent } = useVoiceAssistant();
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

      <View style={styles.center}>
        <VoiceOrb mode={orbModeFor(state)} />
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {label}
        </Text>
        {!present ? <ActivityIndicator color={palette.irisLight} /> : null}
      </View>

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
}: {
  title: string;
  body: string;
  primary: { label: string; onPress: () => void };
  secondary: { label: string; onPress: () => void };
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
        <Button kind="ghost" label={secondary.label} onPress={secondary.onPress} />
      </View>
    </SafeAreaView>
  );
}

// The call screen is always dark, like a phone call, in both themes.
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.night },
  scenario: { color: palette.irisLight, marginTop: spacing.sm },
  call: { flex: 1, justifyContent: 'space-between', paddingBottom: spacing.lg },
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
});
