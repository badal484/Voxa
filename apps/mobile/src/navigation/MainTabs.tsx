import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ComingSoonScreen } from '../features/placeholder/ComingSoonScreen';
import { HomeScreen } from '../features/home/HomeScreen';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { fonts, useTheme } from '../theme';
import type { MainTabParams } from './types';

const Tab = createBottomTabNavigator<MainTabParams>();

const ICONS: Record<keyof MainTabParams, (c: string) => React.ReactNode> = {
  Today: (c) => <Path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z" stroke={c} strokeWidth={2} fill="none" />,
  Practise: (c) => (
    <>
      <Rect x={9} y={3} width={6} height={12} rx={3} stroke={c} strokeWidth={2} fill="none" />
      <Path d="M5 11a7 7 0 0 0 14 0" stroke={c} strokeWidth={2} fill="none" />
    </>
  ),
  Notebook: (c) => (
    <Path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z" stroke={c} strokeWidth={2} fill="none" />
  ),
  Progress: (c) => (
    <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke={c} strokeWidth={2} fill="none" />
  ),
  You: (c) => (
    <>
      <Circle cx={12} cy={8} r={4} stroke={c} strokeWidth={2} fill="none" />
      <Path d="M4 21a8 8 0 0 1 16 0" stroke={c} strokeWidth={2} fill="none" />
    </>
  ),
};

const Practise = () => (
  <ComingSoonScreen
    title="Practise"
    body="Scenarios for interviews, meetings and travel arrive with live conversation."
  />
);
const Notebook = () => (
  <ComingSoonScreen
    title="Notebook"
    body="Your own mistakes will appear here after your first conversation."
  />
);
const Progress = () => (
  <ComingSoonScreen
    title="Progress"
    body="Your score and level history will show here after the level test."
  />
);

export function MainTabs() {
  const { colors } = useTheme();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.bodySemiBold, fontSize: 12 },
        tabBarIcon: ({ color }) => (
          <Svg width={22} height={22} viewBox="0 0 24 24">
            {ICONS[route.name](color)}
          </Svg>
        ),
      })}
    >
      <Tab.Screen name="Today" component={HomeScreen} />
      <Tab.Screen name="Practise" component={Practise} />
      <Tab.Screen name="Notebook" component={Notebook} />
      <Tab.Screen name="Progress" component={Progress} />
      <Tab.Screen name="You" component={ProfileScreen} />
    </Tab.Navigator>
  );
}
