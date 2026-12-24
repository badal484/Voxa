import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import type { PurchasesPackage } from 'react-native-purchases';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { config } from '../../config';
import { en } from '../../i18n/en';
import type { RootStackParams } from '../../navigation/types';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { buy, loadOffering, purchasesAvailable, restore } from '../../services/purchases';
import { radii, spacing, useTheme } from '../../theme';

/** "Ends Tue 14:00": the real end of an offer for this learner, never a fake timer. */
export function offerEndsLabel(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const end = new Date(iso);
  const hours = (end.getTime() - now.getTime()) / 3_600_000;
  if (hours <= 0) return null;
  if (hours < 24) return `${en.paywall.offerEnds} in ${Math.max(1, Math.round(hours))} h`;
  return `${en.paywall.offerEnds} ${end.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

/** Annual first; the paywall shows at most two choices. */
export function orderPackages(pkgs: readonly PurchasesPackage[]): PurchasesPackage[] {
  const rank: Record<string, number> = { ANNUAL: 0, SIX_MONTH: 1, THREE_MONTH: 2, MONTHLY: 3 };
  return [...pkgs]
    .sort((a, b) => (rank[a.packageType] ?? 9) - (rank[b.packageType] ?? 9))
    .slice(0, 2);
}

const hasFreeTrial = (p?: PurchasesPackage) =>
  !!p?.product.introPrice && p.product.introPrice.price === 0;

function Check() {
  const { colors } = useTheme();
  return (
    <View style={[styles.check, { backgroundColor: colors.primarySoft }]}>
      <Text variant="caption" tone="primary">
        ✓
      </Text>
    </View>
  );
}

export function PaywallScreen() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const navigation = useNavigation();
  const { params } = useRoute<RouteProp<RootStackParams, 'Paywall'>>();
  const qc = useQueryClient();
  const offerQ = useQuery({ queryKey: ['offer'], queryFn: api.activeOffer });
  const offer = offerQ.data?.offer ?? null;
  const offeringQ = useQuery({
    queryKey: ['offering', offer?.store.offeringId ?? 'default'],
    queryFn: () => loadOffering(offer),
    enabled: purchasesAvailable() && !offerQ.isLoading,
  });
  const packages = useMemo(
    () => orderPackages(offeringQ.data?.availablePackages ?? []),
    [offeringQ.data],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = packages.find((p) => p.identifier === selectedId) ?? packages[0];
  const [busy, setBusy] = useState<'buy' | 'restore' | 'claim' | null>(null);

  useEffect(() => {
    if (offer) void api.offerShown(offer.id).catch(() => undefined);
  }, [offer]);

  const done = async () => {
    await qc.invalidateQueries({ queryKey: ['billing'] });
    await qc.invalidateQueries({ queryKey: ['offer'] });
    Alert.alert(en.paywall.thanksTitle, en.paywall.thanksBody);
    navigation.goBack();
  };

  const purchase = async () => {
    if (!selected) return;
    setBusy('buy');
    try {
      if ((await buy(selected, offer)) === 'purchased') await done();
    } catch (err) {
      Alert.alert(en.common.retry, friendlyMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const restorePurchases = async () => {
    setBusy('restore');
    try {
      await restore();
      const e = await qc.fetchQuery({ queryKey: ['billing'], queryFn: api.billing, staleTime: 0 });
      if (e.plan === 'free') Alert.alert(en.paywall.restore, en.paywall.nothingToRestore);
      else await done();
    } catch (err) {
      Alert.alert(en.paywall.restore, friendlyMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const claim = async () => {
    if (!offer) return;
    setBusy('claim');
    try {
      await api.claimOffer(offer.id);
      await done();
    } catch (err) {
      Alert.alert(en.paywall.claim, friendlyMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const ends = offerEndsLabel(offer?.expiresAt ?? null);
  const isGrant = offer?.type === 'grant';
  const title =
    params?.reason === 'limit' ? en.paywall.limitTitle : (offer?.title ?? en.paywall.title);

  return (
    <Screen>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={en.paywall.notNow}
          hitSlop={12}
          onPress={() => navigation.goBack()}
        >
          <Text tone="muted">{en.paywall.notNow}</Text>
        </Pressable>
      </View>

      <Animated.View entering={reduced ? undefined : FadeIn} style={{ gap: spacing.sm }}>
        {offer && (
          <View style={[styles.offerTag, { backgroundColor: colors.learner }]}>
            <Text variant="label" style={{ color: colors.onLearner }}>
              {offer.label}
            </Text>
          </View>
        )}
        <Text variant="display">{title}</Text>
        {params?.reason === 'limit' && <Text tone="muted">{en.paywall.limitSub}</Text>}
        {ends && (
          <Text variant="small" tone="warning" accessibilityLiveRegion="polite">
            {ends}
          </Text>
        )}
      </Animated.View>

      <View style={{ gap: spacing.sm }}>
        {en.paywall.benefits.map((b) => (
          <View key={b.title} style={styles.benefit}>
            <Check />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{b.title}</Text>
              <Text variant="small" tone="muted">
                {b.sub}
              </Text>
            </View>
          </View>
        ))}
        <Text variant="small" tone="subtle">
          {en.paywall.alwaysFree}
        </Text>
      </View>

      {isGrant ? (
        <Button label={en.paywall.claim} loading={busy === 'claim'} onPress={claim} />
      ) : !purchasesAvailable() ? (
        <Text tone="muted">{en.paywall.unavailable}</Text>
      ) : offeringQ.isLoading || offerQ.isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : packages.length === 0 ? (
        <View style={{ gap: spacing.sm }}>
          <Text tone="muted">{en.paywall.loadFailed}</Text>
          <Button
            kind="secondary"
            label={en.common.retry}
            onPress={() => void offeringQ.refetch()}
          />
        </View>
      ) : (
        <>
          <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
            {packages.map((p, i) => {
              const on = p.identifier === selected?.identifier;
              return (
                <Pressable
                  key={p.identifier}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${p.product.title}, ${p.product.priceString}`}
                  onPress={() => setSelectedId(p.identifier)}
                  style={[
                    styles.pkg,
                    {
                      borderColor: on ? colors.primary : colors.line,
                      borderWidth: on ? 2 : 1,
                      backgroundColor: on ? colors.primarySoft : colors.surface,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">
                      {p.packageType === 'ANNUAL'
                        ? 'Yearly'
                        : p.packageType === 'MONTHLY'
                          ? 'Monthly'
                          : p.product.title}
                    </Text>
                    {p.product.pricePerMonthString && p.packageType !== 'MONTHLY' && (
                      <Text variant="small" tone="muted">
                        {p.product.pricePerMonthString} {en.paywall.perMonth}
                      </Text>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: spacing.xxs }}>
                    {i === 0 && packages.length > 1 && (
                      <View style={[styles.best, { backgroundColor: colors.primary }]}>
                        <Text variant="caption" tone="onPrimary">
                          {en.paywall.bestValue}
                        </Text>
                      </View>
                    )}
                    <Text variant="bodyStrong">{p.product.priceString}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {hasFreeTrial(selected) && (
            <View style={[styles.timeline, { borderColor: colors.line }]}>
              <Text variant="label" tone="subtle">
                {en.paywall.timelineTitle}
              </Text>
              {en.paywall.timeline.map((t, i) => (
                <View key={t.when} style={styles.step}>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: i === 0 ? colors.primary : colors.line },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{t.when}</Text>
                    <Text variant="small" tone="muted">
                      {t.what}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <Button
            label={hasFreeTrial(selected) ? en.paywall.startTrial : en.paywall.subscribe}
            loading={busy === 'buy'}
            disabled={busy !== null}
            onPress={purchase}
          />
        </>
      )}

      <View style={styles.links}>
        <Button
          kind="ghost"
          label={en.paywall.restore}
          loading={busy === 'restore'}
          onPress={restorePurchases}
        />
        <Button
          kind="ghost"
          label={en.paywall.haveCode}
          onPress={() => navigation.navigate('RedeemCode')}
        />
      </View>
      <Text variant="caption" tone="subtle" center>
        {en.paywall.legal}
      </Text>
      <View style={styles.legalLinks}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={en.paywall.terms}
          onPress={() => void Linking.openURL(config.termsUrl)}
        >
          <Text variant="caption" tone="primary">
            {en.paywall.terms}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={en.paywall.privacy}
          onPress={() => void Linking.openURL(config.privacyUrl)}
        >
          <Text variant="caption" tone="primary">
            {en.paywall.privacy}
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-end' },
  offerTag: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  benefit: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  check: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  pkg: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
    minHeight: 72,
  },
  best: { borderRadius: radii.pill, paddingHorizontal: spacing.xs, paddingVertical: 2 },
  timeline: { borderWidth: 1, borderRadius: radii.xl, padding: spacing.md, gap: spacing.sm },
  step: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: radii.pill, marginTop: 7 },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', gap: spacing.lg },
});
