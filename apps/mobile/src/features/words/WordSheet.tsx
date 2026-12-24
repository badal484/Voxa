import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { findLanguage } from '@voxa/shared';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

/** A tapped word: how to say it, what it means, in the learner's language, and an example. */
export function WordSheet() {
  const { params } = useRoute<RouteProp<RootStackParams, 'Word'>>();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const native = useSession((s) => s.me?.profile.nativeLanguage);
  const language = native ? findLanguage(native) : undefined;
  const word = params.word.toLowerCase();
  const q = useQuery({
    queryKey: ['word', word],
    queryFn: () => api.lookupWord(word),
    staleTime: Infinity,
    retry: 1,
  });
  const save = useMutation({
    mutationFn: () =>
      api.saveWord({
        word: q.data!.word,
        meaning: q.data!.meaning,
        translation: q.data!.translation,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notebook'] }),
  });

  return (
    <Screen
      footer={
        q.data ? (
          <>
            <Button
              label={save.isSuccess ? en.word.saved : en.word.save}
              disabled={save.isSuccess}
              loading={save.isPending}
              onPress={() => save.mutate()}
              testID="word-save"
            />
            <Button kind="ghost" label={en.word.close} onPress={() => navigation.goBack()} />
          </>
        ) : (
          <Button kind="ghost" label={en.word.close} onPress={() => navigation.goBack()} />
        )
      }
    >
      {q.isPending ? <ActivityIndicator /> : null}
      {q.isError ? <Text tone="warning">{friendlyMessage(q.error)}</Text> : null}
      {q.data ? (
        <>
          <Text variant="display">{q.data.word}</Text>
          <Text tone="muted" accessibilityLabel={en.word.sayA11y(q.data.stress)}>
            {q.data.ipa} · {q.data.partOfSpeech}
          </Text>
          <View style={[styles.stress, { backgroundColor: colors.primarySoft }]}>
            <Text variant="label" tone="primary">
              {en.word.stress}
            </Text>
            <Text variant="h2">{q.data.stress}</Text>
          </View>
          <Text variant="label">{en.word.meaning}</Text>
          <Text>{q.data.meaning}</Text>
          {q.data.translation && language ? (
            <>
              <Text variant="label">{language.native}</Text>
              <Text variant="h2">{q.data.translation}</Text>
            </>
          ) : null}
          <Text variant="label">{en.word.example}</Text>
          <Text>“{q.data.example}”</Text>
          {save.isError ? <Text tone="warning">{friendlyMessage(save.error)}</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stress: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.xxs },
});
