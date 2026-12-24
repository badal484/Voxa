import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Screen } from '../src/components/Screen';
import { layoutFor, MAX_CONTENT_WIDTH } from '../src/theme/layout';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

let mockWindow = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

// Real phone sizes, in points: iPhone SE, small Android, iPhone 15, Pro Max, unfolded fold, tablet.
const PHONES = {
  se: [320, 568],
  smallAndroid: [360, 640],
  iphone: [390, 844],
  proMax: [430, 932],
  fold: [673, 841],
  tablet: [820, 1180],
  landscape: [844, 390],
} as const;

describe('layout for every phone', () => {
  it('flags small and wide screens', () => {
    expect(layoutFor(...PHONES.se).compact).toBe(true);
    expect(layoutFor(...PHONES.iphone).compact).toBe(false);
    expect(layoutFor(...PHONES.fold).wide).toBe(true);
    expect(layoutFor(...PHONES.landscape).short).toBe(true);
    expect(layoutFor(390, 844, 1.5).largeText).toBe(true);
  });

  it('keeps content phone-width on tablets and foldables', () => {
    expect(layoutFor(...PHONES.tablet).contentWidth).toBe(MAX_CONTENT_WIDTH);
    expect(layoutFor(...PHONES.se).contentWidth).toBe(320);
  });

  it('scales design sizes within limits, and keeps big ones under a quarter of the height', () => {
    expect(layoutFor(...PHONES.iphone).scale(100)).toBe(100);
    for (const [w, h] of Object.values(PHONES)) {
      const s = layoutFor(w, h).scale(168);
      expect(s).toBeGreaterThanOrEqual(Math.min(134, Math.round(h * 0.24)));
      expect(s).toBeLessThanOrEqual(Math.round(h * 0.24));
      const small = layoutFor(w, h).scale(44);
      expect(small).toBeGreaterThanOrEqual(35);
      expect(small).toBeLessThanOrEqual(53);
    }
  });
});

describe('Screen', () => {
  it('scrolls on short windows and with large text, even when asked not to', async () => {
    mockWindow = { width: 844, height: 390, fontScale: 1, scale: 3 };
    const scrolls = () => JSON.stringify(screen.toJSON()).includes('RCTScrollView');
    const { rerender } = await render(
      <Screen scroll={false}>
        <Text>Hi</Text>
      </Screen>,
    );
    expect(scrolls()).toBe(true);

    mockWindow = { width: 390, height: 844, fontScale: 1, scale: 3 };
    await rerender(
      <Screen scroll={false}>
        <Text>Hi</Text>
      </Screen>,
    );
    expect(scrolls()).toBe(false);

    mockWindow = { width: 390, height: 844, fontScale: 2, scale: 3 };
    await rerender(
      <Screen scroll={false}>
        <Text>Hi</Text>
      </Screen>,
    );
    expect(scrolls()).toBe(true);
    expect(screen.getByText('Hi')).toBeTruthy();
  });
});
