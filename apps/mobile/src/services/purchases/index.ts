import type { ActiveOffer } from '@voxa/shared';
import { Platform } from 'react-native';
import Purchases, {
  type PurchasesOffering,
  type PurchasesPackage,
  type PurchasesPromotionalOffer,
} from 'react-native-purchases';
import { config } from '../../config';
import { api } from '../api';

/**
 * The store side of plans (RevenueCat). The server stays the source of truth: after every
 * purchase or restore we ask it to re-check, and the app shows what the server says.
 */
let configuredFor: string | null = null;

const apiKey = () => (Platform.OS === 'ios' ? config.revenueCat.ios : config.revenueCat.android);
export const purchasesAvailable = () => apiKey().length > 0;

/** Ties store purchases to the Voxa account (RevenueCat app user id = our user id). */
export async function identify(userId: string): Promise<void> {
  if (!purchasesAvailable() || configuredFor === userId) return;
  if (configuredFor === null) {
    Purchases.configure({ apiKey: apiKey(), appUserID: userId });
  } else {
    await Purchases.logIn(userId);
  }
  configuredFor = userId;
}

export async function signOutPurchases(): Promise<void> {
  if (!purchasesAvailable() || configuredFor === null) return;
  configuredFor = null;
  await Purchases.logOut().catch(() => undefined);
}

/** The paywall's packages: an offer's RevenueCat offering when there is one, else the default. */
export async function loadOffering(offer?: ActiveOffer | null): Promise<PurchasesOffering | null> {
  if (!purchasesAvailable()) return null;
  const offerings = await Purchases.getOfferings();
  const id = offer?.store.offeringId;
  return (id ? offerings.all[id] : undefined) ?? offerings.current;
}

export type PurchaseOutcome = 'purchased' | 'cancelled';

/**
 * Buys a package. A store-side offer (Apple promotional offer, Google developer offer) is
 * applied when the active offer names one for this product.
 */
export async function buy(
  pkg: PurchasesPackage,
  offer?: ActiveOffer | null,
): Promise<PurchaseOutcome> {
  try {
    const appleOfferId = offer?.store.appleOfferId;
    const googleOfferId = offer?.store.googleOfferId;
    if (Platform.OS === 'ios' && appleOfferId) {
      const discount = pkg.product.discounts?.find((d) => d.identifier === appleOfferId);
      const signed: PurchasesPromotionalOffer | undefined = discount
        ? await Purchases.getPromotionalOffer(pkg.product, discount)
        : undefined;
      if (signed) await Purchases.purchaseDiscountedPackage(pkg, signed);
      else await Purchases.purchasePackage(pkg);
    } else if (Platform.OS === 'android' && googleOfferId) {
      const option = pkg.product.subscriptionOptions?.find((o) => o.id.endsWith(googleOfferId));
      if (option) await Purchases.purchaseSubscriptionOption(option);
      else await Purchases.purchasePackage(pkg);
    } else {
      await Purchases.purchasePackage(pkg);
    }
  } catch (err) {
    if ((err as { userCancelled?: boolean | null }).userCancelled) return 'cancelled';
    throw err;
  }
  await api.refreshBilling();
  return 'purchased';
}

export async function restore(): Promise<void> {
  if (purchasesAvailable()) await Purchases.restorePurchases();
  await api.refreshBilling();
}
