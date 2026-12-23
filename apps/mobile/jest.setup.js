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
