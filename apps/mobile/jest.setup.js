jest.mock('react-native-mmkv', () => {
  const store = new Map();
  return {
    createMMKV: () => ({
      set: (k, v) => store.set(k, v),
      getString: (k) => store.get(k),
      remove: (k) => store.delete(k),
    }),
  };
});

jest.mock('react-native-keychain', () => {
  let saved = false;
  return {
    ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AccessibleAfterFirstUnlockThisDeviceOnly' },
    setGenericPassword: jest.fn(async (username, password) => {
      saved = { username, password };
      return { service: 'test' };
    }),
    getGenericPassword: jest.fn(async () => saved),
    resetGenericPassword: jest.fn(async () => {
      saved = false;
      return true;
    }),
  };
});

// Minimal Reanimated stand-in for the APIs the app uses: animations resolve to their end value.
jest.mock('react-native-worklets', () => ({}));
jest.mock('react-native-reanimated', () => {
  const { View, Text, Image, ScrollView } = require('react-native');
  const identity = (v) => v;
  const easing = new Proxy(() => identity, { get: () => () => identity });
  return {
    __esModule: true,
    default: { View, Text, Image, ScrollView, createAnimatedComponent: identity },
    useSharedValue: (v) => {
      const sv = { value: v, get: () => sv.value, set: (n) => (sv.value = n) };
      return sv;
    },
    useAnimatedStyle: (fn) => fn(),
    useAnimatedProps: (fn) => fn(),
    FadeIn: {},
    FadeOut: {},
    useReducedMotion: () => true,
    withSpring: identity,
    withTiming: identity,
    withDelay: (_ms, v) => v,
    withRepeat: identity,
    cancelAnimation: () => {},
    withSequence: (...v) => v[v.length - 1],
    Easing: easing,
  };
});

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    logIn: jest.fn(async () => ({ created: false })),
    logOut: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ all: {}, current: null })),
    purchasePackage: jest.fn(async () => ({})),
    purchaseDiscountedPackage: jest.fn(async () => ({})),
    purchaseSubscriptionOption: jest.fn(async () => ({})),
    getPromotionalOffer: jest.fn(async () => undefined),
    restorePurchases: jest.fn(async () => ({})),
  },
}));

// No Firebase config in tests: push reports itself unavailable.
jest.mock('@react-native-firebase/app', () => ({ getApps: () => [] }));
jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: { NOT_DETERMINED: -1, DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(async () => 'test-token'),
  hasPermission: jest.fn(async () => -1),
  requestPermission: jest.fn(async () => 1),
  onTokenRefresh: jest.fn(() => () => {}),
  onNotificationOpenedApp: jest.fn(() => () => {}),
  getInitialNotification: jest.fn(async () => null),
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ type: 'success', data: { idToken: 'google-id-token' } })),
    signOut: jest.fn(async () => null),
  },
  isErrorWithCode: (e) => !!e && typeof e.code === 'string',
  statusCodes: { IN_PROGRESS: 'IN_PROGRESS', SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED' },
}));

jest.mock('@react-native-firebase/crashlytics', () => {
  const instance = {};
  return {
    getCrashlytics: jest.fn(() => instance),
    setCrashlyticsCollectionEnabled: jest.fn(async () => undefined),
    recordError: jest.fn(),
    log: jest.fn(),
    setAttribute: jest.fn(async () => undefined),
  };
});

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(async () => 'reminders'),
    createTriggerNotification: jest.fn(async () => 'id'),
    cancelTriggerNotifications: jest.fn(async () => undefined),
    getTriggerNotificationIds: jest.fn(async () => []),
  },
  AndroidImportance: { DEFAULT: 3 },
  RepeatFrequency: { DAILY: 1 },
  TriggerType: { TIMESTAMP: 0 },
}));
