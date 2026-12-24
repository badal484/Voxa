import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { HELP_ARTICLES, HELP_TOPICS, type HelpArticle } from '@voxa/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';

/** Articles whose question or answer contains every word typed (case and accents ignored). */
export function searchHelp(query: string, articles: readonly HelpArticle[] = HELP_ARTICLES) {
  const fold = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...articles];
  return articles.filter((a) => {
    const text = fold(`${a.question} ${a.answer}`);
    return words.every((w) => text.includes(w));
  });
}

function Article({ article }: { article: HelpArticle }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.article, { borderColor: colors.line, backgroundColor: colors.surface }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={article.question}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={styles.question}
        testID={`help-${article.id}`}
      >
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {article.question}
        </Text>
        <Text tone="muted">{open ? '−' : '+'}</Text>
      </Pressable>
      {open ? (
        <Animated.View entering={reduced ? undefined : FadeIn.duration(180)}>
          <Text tone="muted" style={styles.answer}>
            {article.answer}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function HelpScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParams>>();
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchHelp(query), [query]);
  const requests = useQuery({ queryKey: ['support'], queryFn: api.supportTickets });
  const unread = requests.data?.unread ?? 0;
  const topics = Object.keys(HELP_TOPICS) as HelpArticle['topic'][];

  return (
    <Screen>
      <Text variant="h1">{en.support.title}</Text>
      <TextField
        label={en.support.search}
        placeholder={en.support.searchPlaceholder}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        testID="help-search"
      />
      {results.length === 0 ? <Text tone="muted">{en.support.noResults}</Text> : null}
      {topics.map((topic) => {
        const items = results.filter((a) => a.topic === topic);
        if (items.length === 0) return null;
        return (
          <View key={topic} style={styles.topic}>
            <Text variant="label" tone="primary">
              {HELP_TOPICS[topic]}
            </Text>
            {items.map((a) => (
              <Article key={a.id} article={a} />
            ))}
          </View>
        );
      })}
      <Card style={styles.contact}>
        <Text variant="h2">{en.support.stillNeedHelp}</Text>
        <Text tone="muted">{en.support.stillNeedHelpBody}</Text>
        <Button
          label={en.support.contact}
          onPress={() => navigation.navigate('ContactSupport', {})}
          testID="help-contact"
        />
        {requests.data && requests.data.items.length > 0 ? (
          <Button
            kind="secondary"
            label={unread ? en.support.requestsUnread(unread) : en.support.requests}
            onPress={() => navigation.navigate('SupportRequests')}
            testID="help-requests"
          />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topic: { gap: spacing.xs },
  article: { borderWidth: 1, borderRadius: radii.md, overflow: 'hidden' },
  question: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    minHeight: 48,
  },
  answer: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  contact: { gap: spacing.sm },
});
