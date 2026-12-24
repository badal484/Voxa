import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CANCEL_REASONS, type CancelFeedbackBody, type Entitlement } from '@voxa/shared';
import { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { OptionCard } from '../../components/OptionCard';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { radii, spacing, useTheme } from '../../theme';
import { shortDate, storeSubscriptionsUrl } from './storeLinks';

/** The learner's plan: a payment problem to fix, or managing and cancelling (never hidden). */
export function SubscriptionScreen() {
  const e = useQuery({ queryKey: ['billing'], queryFn: api.billing }).data;
  if (!e)
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  return e.status === 'billing_issue' ? <PaymentProblem e={e} /> : <Manage e={e} />;
}

function openStore(e: Entitlement) {
  const url = storeSubscriptionsUrl(e.store);
  if (url) void Linking.openURL(url);
}

function PlanCard({ e }: { e: Entitlement }) {
  const { colors } = useTheme();
  const date = shortDate(e.expiresAt);
  const store =
    e.store === 'play_store' ? en.sub.play : e.store === 'app_store' ? en.sub.apple : null;
  const line =
    e.status === 'granted'
      ? en.sub.granted(date)
      : e.status === 'cancelled_active'
        ? en.sub.cancelledUntil(date)
        : e.willRenew && date && store
          ? en.sub.renews(date, store)
          : date
            ? en.sub.until(date)
            : null;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Text variant="h2">{en.plan[e.plan]}</Text>
      {line ? <Text tone="muted">{line}</Text> : null}
    </View>
  );
}

function PaymentProblem({ e }: { e: Entitlement }) {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const date = shortDate(e.expiresAt);
  return (
    <Screen
      footer={
        <>
          {storeSubscriptionsUrl(e.store) ? (
            <Button
              label={e.store === 'app_store' ? en.sub.fixApple : en.sub.fixPlay}
              onPress={() => openStore(e)}
            />
          ) : null}
          <Button
            kind="ghost"
            label={en.sub.help}
            onPress={() => navigation.navigate('ContactSupport', { category: 'billing' })}
          />
        </>
      }
    >
      <Text variant="h1">{en.sub.problemTitle}</Text>
      <Text tone="muted">{en.sub.problemBody}</Text>
      <View style={[styles.card, { backgroundColor: colors.warningBg, borderColor: colors.line }]}>
        <Text variant="bodyStrong">{en.sub.stillAccess(en.plan[e.plan], date)}</Text>
      </View>
      <PlanCard e={e} />
      <Text variant="small" tone="muted">
        {e.store === 'app_store' ? en.sub.fixesApple : en.sub.fixesPlay}
      </Text>
    </Screen>
  );
}

function Manage({ e }: { e: Entitlement }) {
  const navigation = useNavigation();
  const [reason, setReason] = useState<(typeof CANCEL_REASONS)[number] | null>(null);
  const [step, setStep] = useState<'plan' | 'why'>('plan');
  const tell = useMutation({ mutationFn: (body: CancelFeedbackBody) => api.cancelFeedback(body) });
  const paid = e.plan !== 'free' && (e.store === 'play_store' || e.store === 'app_store');

  if (!paid) {
    return (
      <Screen>
        <Text variant="h1">{en.sub.title}</Text>
        <PlanCard e={e} />
        <Text tone="muted">{e.plan === 'free' ? en.sub.freeNote : en.sub.notStoreNote}</Text>
        {e.plan === 'free' ? (
          <Button
            label={en.plan.upgrade}
            onPress={() => navigation.navigate('Paywall', { reason: 'upgrade' })}
          />
        ) : null}
      </Screen>
    );
  }

  if (step === 'plan' || e.status === 'cancelled_active') {
    return (
      <Screen
        footer={
          e.status === 'cancelled_active' ? (
            <Button label={en.sub.resume} onPress={() => openStore(e)} />
          ) : (
            <>
              <Button kind="secondary" label={en.sub.change} onPress={() => openStore(e)} />
              <Button kind="ghost" label={en.sub.cancel} onPress={() => setStep('why')} />
            </>
          )
        }
      >
        <Text variant="h1">{en.sub.title}</Text>
        <PlanCard e={e} />
        <Text tone="muted">{en.sub.keepNote}</Text>
      </Screen>
    );
  }

  const go = async () => {
    if (reason) await tell.mutateAsync({ reason }).catch(() => undefined);
    if (reason === 'not_working') navigation.navigate('ContactSupport', { category: 'technical' });
    else openStore(e);
  };
  return (
    <Screen
      footer={
        <>
          <Button label={en.sub.keep} onPress={() => navigation.goBack()} />
          <Button
            kind="ghost"
            label={reason === 'not_working' ? en.sub.tellUs : en.sub.continueCancel}
            loading={tell.isPending}
            onPress={go}
          />
          <Text variant="caption" tone="muted" center>
            {e.store === 'app_store' ? en.sub.neverHiddenApple : en.sub.neverHiddenPlay}
          </Text>
        </>
      }
    >
      <Text variant="h1">{en.sub.whyTitle}</Text>
      <Text tone="muted">{en.sub.whySub}</Text>
      <View style={{ gap: spacing.xs }} accessibilityRole="radiogroup">
        {CANCEL_REASONS.map((r) => (
          <OptionCard
            key={r}
            title={en.sub.reasons[r]}
            selected={reason === r}
            onPress={() => setReason(r)}
          />
        ))}
      </View>
      {reason === 'too_expensive' && e.plan === 'premium' ? (
        <Text tone="muted">{en.sub.cheaper}</Text>
      ) : null}
      <Text variant="small" tone="muted">
        {en.sub.progressSaved}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radii.xl, padding: spacing.md, gap: spacing.xxs },
});
