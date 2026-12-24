import type { Store } from '@voxa/shared';

/** The store's own subscription page, where cancelling, switching and payment details live. */
export function storeSubscriptionsUrl(store: Store | null): string | null {
  if (store === 'play_store')
    return 'https://play.google.com/store/account/subscriptions?package=app.voxa';
  if (store === 'app_store') return 'https://apps.apple.com/account/subscriptions';
  return null;
}

export const shortDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null;
