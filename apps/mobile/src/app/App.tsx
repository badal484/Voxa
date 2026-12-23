import {
  DefaultTheme,
  NavigationContainer,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SplashScreen } from '../features/splash/SplashScreen';
import { RootNavigator } from '../navigation/RootNavigator';
import { useSession } from '../stores/session';
import { motion, useTheme } from '../theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, staleTime: 30_000 } },
});

export default function App() {
  const { dark, colors } = useTheme();
  const status = useSession((s) => s.status);
  const boot = useSession((s) => s.boot);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    void boot();
    // Let the brand animation finish once, even if the session loads faster.
    const t = setTimeout(() => setSplashDone(true), motion.splash + 300);
    return () => clearTimeout(t);
  }, [boot]);

  const navTheme: NavTheme = {
    ...DefaultTheme,
    dark,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.text,
      border: colors.line,
    },
  };

  const showSplash = status === 'booting' || !splashDone;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar barStyle={showSplash || dark ? 'light-content' : 'dark-content'} />
        {showSplash ? (
          <SplashScreen />
        ) : (
          <NavigationContainer theme={navTheme}>
            <RootNavigator />
          </NavigationContainer>
        )}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
