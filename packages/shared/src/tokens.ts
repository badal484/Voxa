/**
 * Voxa design tokens: the single source for colours, type, spacing, radii and motion.
 * Mirrors the "Main" board of the design canvas. Used by the mobile app and admin panel.
 */
export const palette = {
  iris: '#5146E5',
  irisPressed: '#3B31C9',
  irisDeep: '#2E2799',
  irisMist: '#ECEBFF',
  irisLight: '#A9A4FF',
  coral: '#F08A4B',
  coralSoft: '#FFC9A6',
  mint: '#127A64',
  mintBg: '#DDF5EE',
  amber: '#A4500C',
  amberBg: '#FFF0E0',
  ink: '#12142B',
  ink2: '#4A4E69',
  muted: '#6B6F86',
  line: '#E4E6EF',
  bg: '#F5F6FA',
  surface: '#FFFFFF',
  night: '#0E1022',
  nightSurface: '#1A1D38',
  nightLine: '#2A2E52',
} as const;

export interface ColorScheme {
  bg: string;
  surface: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  line: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  learner: string;
  onLearner: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
}

export const lightColors: ColorScheme = {
  bg: palette.bg,
  surface: palette.surface,
  text: palette.ink,
  textMuted: palette.ink2,
  textSubtle: palette.muted,
  line: palette.line,
  primary: palette.iris,
  primaryPressed: palette.irisPressed,
  primarySoft: palette.irisMist,
  onPrimary: '#FFFFFF',
  learner: palette.coral,
  onLearner: palette.ink,
  success: palette.mint,
  successBg: palette.mintBg,
  warning: palette.amber,
  warningBg: palette.amberBg,
};

export const darkColors: ColorScheme = {
  bg: palette.night,
  surface: palette.nightSurface,
  text: '#F2F3FA',
  textMuted: '#C9CBDA',
  textSubtle: '#9A9DB8',
  line: palette.nightLine,
  primary: palette.irisLight,
  primaryPressed: '#C9C5FF',
  primarySoft: '#221E52',
  onPrimary: palette.ink,
  learner: palette.coral,
  onLearner: palette.ink,
  success: '#6FD6BB',
  successBg: '#123A31',
  warning: '#FFB27D',
  warningBg: '#3A2616',
};

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;
export const radii = { sm: 10, md: 14, lg: 18, xl: 22, xxl: 28, pill: 999 } as const;

export const fonts = {
  display: 'SpaceGrotesk-SemiBold',
  displayMedium: 'SpaceGrotesk-Medium',
  body: 'Inter-Regular',
  bodyMedium: 'Inter-Medium',
  bodySemiBold: 'Inter-SemiBold',
} as const;

export const typeScale = {
  display: { fontSize: 34, lineHeight: 38, letterSpacing: -0.7 },
  h1: { fontSize: 28, lineHeight: 32, letterSpacing: -0.5 },
  h2: { fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodySmall: { fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
} as const;

/** Motion in milliseconds; springs as Reanimated configs. */
export const motion = {
  fast: 150,
  base: 250,
  slow: 400,
  splash: 1400,
  spring: { damping: 18, stiffness: 220, mass: 1 },
  springBouncy: { damping: 12, stiffness: 260, mass: 1 },
  pressScale: 0.97,
} as const;
