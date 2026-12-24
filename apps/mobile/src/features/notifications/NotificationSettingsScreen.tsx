import type { TodayPlan } from '@voxa/shared';
import { syncReminders } from '../../services/reminders';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationPreferences, UpdatePreferencesBody } from '@voxa/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { pushPermission, type PushPermission } from '../../services/push';
import { useSession } from '../../stores/session';
import { radii, spacing, useTheme } from '../../theme';

const CATEGORIES = ['reminders', 'progress', 'coach', 'product', 'offers'] as const;
const REMINDER_TIMES = [null, '08:00', '12:30', '18:00', '20:00'] as const;
/** Quiet-hour windows to choose from; the learner's own, if different, is shown too. */
const QUIET_WINDOWS: readonly (readonly [string, string])[] = [
  ['21:00', '07:00'],
  ['22:00', '08:00'],
  ['23:00', '09:00'],
  ['20:00', '09:00'],
];
const TEEN = new Set(['under_13', '13_17']);

function Row({
  title,
  sub,
  value,
  onChange,
  disabled,
}: {
  title: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { borderBottomColor: colors.line }]}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {sub && (
          <Text variant="small" tone="muted">
            {sub}
          </Text>
        )}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.line }}
      />
    </View>
  );
}

export function NotificationSettingsScreen() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const teen = TEEN.has(useSession((s) => s.me?.profile.ageBand) ?? '');
  const prefs = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: api.notificationPreferences,
  });
  const [permission, setPermission] = useState<PushPermission | null>(null);
  useEffect(() => {
    void pushPermission().then(setPermission);
  }, []);
  const save = useMutation({
    mutationFn: (body: UpdatePreferencesBody) => api.updateNotificationPreferences(body),
    // Switches move at once; the server's answer is the final word.
    onMutate: (body) => {
      const prev = qc.getQueryData<NotificationPreferences>(['notification-prefs']);
      if (prev) {
        qc.setQueryData<NotificationPreferences>(['notification-prefs'], {
          ...prev,
          ...body,
          categories: {
            ...prev.categories,
            ...(body.categories as NotificationPreferences['categories']),
          },
        });
      }
      return { prev };
    },
    onError: (_e, _b, ctx) => ctx?.prev && qc.setQueryData(['notification-prefs'], ctx.prev),
    onSuccess: (p) => {
      qc.setQueryData(['notification-prefs'], p);
      const plan = qc.getQueryData<TodayPlan>(['today']);
      void syncReminders(p, plan?.streak?.practisedToday ?? false);
    },
  });
  const p = prefs.data;

  return (
    <Screen>
      <Text variant="h1">{en.notifications.title}</Text>
      {permission === 'denied' && (
        <View style={[styles.banner, { backgroundColor: colors.warningBg }]}>
          <Text tone="warning">{en.notifications.pushOff}</Text>
          <Button
            kind="secondary"
            label={en.notifications.openSettings}
            onPress={() => void Linking.openSettings()}
          />
        </View>
      )}
      {!p ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <View
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
          >
            {CATEGORIES.map((c) => {
              const marketing = c === 'product' || c === 'offers';
              const copy = en.notifications.categories[c]!;
              return (
                <Row
                  key={c}
                  title={copy.title}
                  sub={marketing && teen ? en.notifications.teenOff : copy.sub}
                  value={!!p.categories[c]?.push && (!marketing || (p.marketingConsent && !teen))}
                  disabled={marketing && teen}
                  onChange={(v) =>
                    save.mutate(
                      marketing && v && !p.marketingConsent
                        ? { marketingConsent: true, categories: { [c]: { push: true } } }
                        : { categories: { [c]: { push: v } } },
                    )
                  }
                />
              );
            })}
            <Text variant="caption" tone="subtle" style={{ paddingVertical: spacing.sm }}>
              {en.notifications.accountNote}
            </Text>
          </View>

          <Text variant="label" tone="subtle">
            {en.notifications.reminderTime}
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {REMINDER_TIMES.map((t) => {
              const on = p.reminderTime === t;
              const label = t ?? en.notifications.reminderAuto;
              return (
                <Button
                  key={label}
                  kind={on ? 'primary' : 'secondary'}
                  label={label}
                  onPress={() => save.mutate({ reminderTime: t })}
                />
              );
            })}
          </View>

          {!teen && (
            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
            >
              <Row
                title={en.notifications.marketing}
                sub={en.notifications.marketingSub}
                value={p.marketingConsent}
                onChange={(v) => save.mutate({ marketingConsent: v })}
              />
            </View>
          )}
          <Text variant="label" tone="subtle">
            {en.notifications.quietHours}
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {(QUIET_WINDOWS.some(([a, b]) => a === p.quietStart && b === p.quietEnd)
              ? QUIET_WINDOWS
              : [[p.quietStart, p.quietEnd] as const, ...QUIET_WINDOWS]
            ).map(([start, end]) => {
              const on = p.quietStart === start && p.quietEnd === end;
              return (
                <Button
                  key={`${start}-${end}`}
                  kind={on ? 'primary' : 'secondary'}
                  label={en.notifications.quietWindow(start, end)}
                  accessibilityLabel={en.notifications.quietWindowA11y(start, end)}
                  onPress={() => save.mutate({ quietStart: start, quietEnd: end })}
                />
              );
            })}
          </View>
          <Text variant="small" tone="muted">
            {en.notifications.quietSub(p.quietStart, p.quietEnd)}
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, paddingHorizontal: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 64,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  banner: { borderRadius: radii.xl, padding: spacing.md, gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
