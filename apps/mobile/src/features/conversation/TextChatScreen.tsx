import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { sessionTitle, type TextConversation, type TranscriptTurn } from '@voxa/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { ApiClientError, friendlyMessage } from '../../services/api/errors';
import { fonts, MAX_CONTENT_WIDTH, radii, spacing, typeScale, useTheme } from '../../theme';
import { formatClock } from './helpers';

type Props = NativeStackScreenProps<RootStackParams, 'TextChat'>;

/** Seconds left until the chat's end, never negative. */
export function secondsLeft(endsAt: string, now = Date.now()): number {
  return Math.max(0, Math.round((new Date(endsAt).getTime() - now) / 1000));
}

function Bubble({ turn }: { turn: TranscriptTurn }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const mine = turn.role === 'learner';
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn}
      accessible
      accessibilityLabel={`${mine ? en.textChat.you : en.textChat.coach}: ${turn.text}`}
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', backgroundColor: colors.primary }
          : {
              alignSelf: 'flex-start',
              backgroundColor: colors.surface,
              borderColor: colors.line,
              borderWidth: 1,
            },
      ]}
    >
      <Text tone={mine ? 'onPrimary' : 'default'}>{turn.text}</Text>
    </Animated.View>
  );
}

export function TextChatScreen({ route, navigation }: Props) {
  const { scenarioId } = route.params;
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [chat, setChat] = useState<TextConversation | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const list = useRef<FlatList<TranscriptTurn>>(null);

  const toFeedback = useCallback(
    (sessionId: string) => {
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
      void queryClient.invalidateQueries({ queryKey: ['today'] });
      navigation.replace('Feedback', { sessionId, scenarioId });
    },
    [navigation, queryClient, scenarioId],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .openTextChat(scenarioId)
      .then((c) => !cancelled && setChat(c))
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.code === 'PLAN_LIMIT_REACHED') {
          navigation.replace('Paywall', { reason: 'limit' });
          return;
        }
        if (err instanceof ApiClientError && err.code === 'PARENTAL_CONSENT_REQUIRED') {
          navigation.replace('ParentConsent');
          return;
        }
        setError(friendlyMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [scenarioId, navigation]);

  useEffect(() => {
    if (!chat) return;
    const tick = () => setLeft(secondsLeft(chat.endsAt));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [chat]);

  const send = async () => {
    const text = draft.trim();
    if (!chat || !text || sending) return;
    setSending(true);
    setError(null);
    // Show the learner's message straight away; the server's copy replaces it.
    const optimistic: TranscriptTurn = { role: 'learner', text, atMs: Date.now() };
    setChat({ ...chat, turns: [...chat.turns, optimistic] });
    setDraft('');
    try {
      setChat(await api.sendTextMessage(chat.sessionId, text));
    } catch (err) {
      setChat(chat);
      if (err instanceof ApiClientError && err.code === 'CONFLICT') {
        // Time's up or the chat is long enough: end it (safe to repeat) and show feedback.
        Alert.alert(en.textChat.timeUp);
        await api.endTextChat(chat.sessionId).catch(() => undefined);
        toFeedback(chat.sessionId);
        return;
      }
      setDraft(text);
      setError(en.textChat.notSent);
    } finally {
      setSending(false);
    }
  };

  const end = () => {
    if (!chat) return navigation.goBack();
    Alert.alert(en.textChat.endConfirmTitle, en.textChat.endConfirmBody, [
      { text: en.textChat.keepWriting, style: 'cancel' },
      {
        text: en.textChat.end,
        onPress: () => {
          void api
            .endTextChat(chat.sessionId)
            .catch(() => undefined)
            .finally(() => toFeedback(chat.sessionId));
        },
      },
    ]);
  };

  if (!chat) {
    return (
      <SafeAreaView style={[styles.root, styles.center, { backgroundColor: colors.bg }]}>
        {error ? (
          <>
            <Text center>{error}</Text>
            <Button
              kind="ghost"
              label={en.conversation.close}
              onPress={() => navigation.goBack()}
            />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { borderBottomColor: colors.line }]}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{sessionTitle(scenarioId)}</Text>
          {left !== null ? (
            <Text variant="caption" tone="muted">
              {formatClock(left)} {en.textChat.left}
            </Text>
          ) : null}
        </View>
        <Button kind="secondary" label={en.textChat.end} onPress={end} />
      </View>
      <KeyboardAvoidingView
        style={[styles.root, styles.column]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={list}
          data={chat.turns}
          keyExtractor={(t, i) => `${i}-${t.atMs}`}
          renderItem={({ item }) => <Bubble turn={item} />}
          contentContainerStyle={styles.list}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListHeaderComponent={
            <Text variant="caption" tone="subtle" center style={styles.note}>
              {en.textChat.note}
            </Text>
          }
          ListFooterComponent={
            sending ? (
              <Text variant="small" tone="muted" accessibilityLiveRegion="polite">
                {en.textChat.typing}
              </Text>
            ) : undefined
          }
        />
        {error ? (
          <Text
            variant="small"
            tone="warning"
            style={styles.error}
            accessibilityLiveRegion="polite"
          >
            {error}
          </Text>
        ) : null}
        <View
          style={[
            styles.composer,
            { borderTopColor: colors.line, backgroundColor: colors.surface },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={en.textChat.placeholder}
            placeholderTextColor={colors.textSubtle}
            accessibilityLabel={en.textChat.placeholder}
            multiline
            maxLength={1000}
            style={[
              styles.input,
              { color: colors.text, borderColor: colors.line, backgroundColor: colors.bg },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={en.textChat.send}
            accessibilityState={{ disabled: !draft.trim() || sending }}
            disabled={!draft.trim() || sending}
            onPress={send}
            style={[
              styles.send,
              { backgroundColor: colors.primary, opacity: !draft.trim() || sending ? 0.5 : 1 },
            ]}
          >
            <Text variant="bodyStrong" tone="onPrimary">
              {en.textChat.send}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  list: { padding: spacing.lg, gap: spacing.sm },
  note: { marginBottom: spacing.sm },
  bubble: {
    maxWidth: '82%',
    borderRadius: radii.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  error: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    padding: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    fontFamily: fonts.body,
    fontSize: typeScale.body.fontSize,
  },
  send: {
    minHeight: 44,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
