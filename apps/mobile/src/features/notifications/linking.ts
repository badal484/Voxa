import { DEEP_LINKS } from '@voxa/shared';
import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParams } from '../../navigation/types';

/** Where a notification's deep link takes the learner. Unknown links open Today. */
export function openDeepLink(
  navigation: Pick<NavigationProp<RootStackParams>, 'navigate'>,
  link: string | null | undefined,
) {
  switch (link) {
    case DEEP_LINKS.notebook:
      return navigation.navigate('Main', { screen: 'Notebook' });
    case DEEP_LINKS.progress:
      return navigation.navigate('Main', { screen: 'Progress' });
    case DEEP_LINKS.checkin:
      return navigation.navigate('PlacementIntro', { kind: 'checkin' });
    case DEEP_LINKS.placement:
      return navigation.navigate('PlacementIntro', { kind: 'placement' });
    case DEEP_LINKS.paywall:
      return navigation.navigate('Paywall', {});
    case DEEP_LINKS.offer:
      return navigation.navigate('Paywall', { reason: 'offer' });
    case DEEP_LINKS.inbox:
      return navigation.navigate('Inbox');
    case DEEP_LINKS.support:
      return navigation.navigate('SupportRequests');
    case DEEP_LINKS.subscription:
      return navigation.navigate('Subscription');
    default:
      return navigation.navigate('Main', { screen: 'Today' });
  }
}
