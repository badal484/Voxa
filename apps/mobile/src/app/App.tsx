import { ErrorBoundary } from '../components/ErrorBoundary';
import { crashLog, startCrashReporting } from '../services/crash';
import {
  createNavigationContainerRef,
  DefaultTheme,
  NavigationContainer,
  type LinkingOptions,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { openDeepLink } from '../features/notifications/linking';
import { SplashScreen } from '../features/splash/SplashScreen';
import { RootNavigator } from '../navigation/RootNavigator';
import type { RootStackParams } from '../navigation/types';
import { api } from '../services/api';
import { identify } from '../services/purchases';
import { onPushOpened, registerForPush } from '../services/push';
import { useSession } from '../stores/session';
import { createQueryClient, startQueryCache } from './queryClient';
import { motion, useTheme } from '../theme';

const queryClient = createQueryClient();
startQueryCache(queryClient);

const navigationRef = createNavigationContainerRef<RootStackParams>();

/** voxa:// links from outside the app (email, web). Push taps go through openDeepLink. */
const linking: LinkingOptions<RootStackParams> = {
  prefixes: ['voxa://'],
  config: {
    screens: {
      Main: { screens: { Today: 'today', Notebook: 'notebook', Progress: 'progress' } },
      Paywall: 'paywall',
      Inbox: 'inbox',
      SupportRequests: 'support',
      Subscription: 'subscription',
    },
  },
};

/** Once signed in: tie store purchases to the account, register for push, route push taps. */
function useSignedInServices(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    void identify(userId).catch(() => undefined);
    let stopRefresh: (() => void) | undefined;
    void registerForPush().then((stop) => (stopRefresh = stop));
    const stopOpened = onPushOpened(({ id, link }) => {
      if (id) void api.markOpened(id).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['inbox'] }).catch(() => undefined);
      if (navigationRef.isReady()) openDeepLink(navigationRef, link);
    });
    return () => {
      stopRefresh?.();
      stopOpened();
    };
  }, [userId]);
}

export default function App() {
  const { dark, colors } = useTheme();
  const status = useSession((s) => s.status);
  const boot = useSession((s) => s.boot);
  const userId = useSession((s) => (s.status === 'signedIn' ? s.me?.id : undefined));
  useSignedInServices(userId);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    void startCrashReporting();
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
          <ErrorBoundary>
            <NavigationContainer
              ref={navigationRef}
              theme={navTheme}
              linking={linking}
              onStateChange={() => {
                const route = navigationRef.getCurrentRoute();
                if (route) crashLog(`screen ${route.name}`);
              }}
            >
              <RootNavigator />
            </NavigationContainer>
          </ErrorBoundary>
        )}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
