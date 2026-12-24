import { StackActions, useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';
import { searchEverything } from './search';

/** One search for conversations, your notebook and help. */
export function SearchScreen() {
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const notebook = useQuery({ queryKey: ['notebook'], queryFn: api.notebook }).data;
  const cards = useMemo(() => [...(notebook?.due ?? []), ...(notebook?.recent ?? [])], [notebook]);
  const r = useMemo(() => searchEverything(query, cards), [query, cards]);
  const searched = query.trim().length >= 2;
  const empty = searched && !r.scenarios.length && !r.notebook.length && !r.help.length;

  return (
    <Screen>
      <TextField
        label={en.search.label}
        placeholder={en.search.placeholder}
        value={query}
        onChangeText={setQuery}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        testID="search-input"
      />
      {r.scenarios.length > 0 ? <Text variant="label">{en.search.scenarios}</Text> : null}
      {r.scenarios.map((s) => (
        <Result
          key={s.id}
          title={s.title}
          sub={`${s.subtitle} · ${s.targetMinutes} ${en.practise.minutes}`}
          onPress={() =>
            navigation.dispatch(StackActions.replace('ScenarioDetail', { scenarioId: s.id }))
          }
        />
      ))}
      {r.notebook.length > 0 ? <Text variant="label">{en.search.notebook}</Text> : null}
      {r.notebook.map((c) => (
        <Result
          key={c.id}
          title={c.corrected}
          sub={`${en.feedback.youSaid}: ${c.original}`}
          onPress={() => {
            navigation.goBack();
            navigation.navigate('Main', { screen: 'Notebook' });
          }}
        />
      ))}
      {r.help.length > 0 ? <Text variant="label">{en.search.help}</Text> : null}
      {r.help.map((a) => (
        <Result
          key={a.id}
          title={a.question}
          sub={a.answer}
          onPress={() => navigation.dispatch(StackActions.replace('Help'))}
        />
      ))}
      {empty ? (
        <View style={{ gap: spacing.sm }}>
          <Text tone="muted">{en.search.nothing(query.trim())}</Text>
          <Button
            kind="secondary"
            label={en.search.ask}
            onPress={() => navigation.navigate('ContactSupport', { category: 'feedback' })}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function Result({ title, sub, onPress }: { title: string; sub: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.line, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text variant="bodyStrong">{title}</Text>
      <Text variant="small" tone="muted" numberOfLines={2}>
        {sub}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderRadius: radii.lg, padding: spacing.md, gap: spacing.xxs },
});
