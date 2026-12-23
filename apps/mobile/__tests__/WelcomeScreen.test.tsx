import { fireEvent, render, screen } from '@testing-library/react-native';
import { WelcomeScreen } from '../src/features/onboarding/WelcomeScreen';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

describe('WelcomeScreen', () => {
  it('shows the promise and starts onboarding', async () => {
    const navigate = jest.fn();
    // Only the navigation methods the screen uses are needed here.
    await render(
      <WelcomeScreen
        navigation={{ navigate } as never}
        route={{ key: 'Welcome', name: 'Welcome' } as never}
      />,
    );
    expect(screen.getByText('Speak English with confidence')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('welcome-start'));
    expect(navigate).toHaveBeenCalledWith('NativeLanguage');
    await fireEvent.press(screen.getByText('I already have an account'));
    expect(navigate).toHaveBeenCalledWith('Email');
  });
});
