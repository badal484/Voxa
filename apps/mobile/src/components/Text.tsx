import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { fonts, typeScale, useTheme } from '../theme';

type Variant = 'display' | 'h1' | 'h2' | 'body' | 'bodyStrong' | 'small' | 'caption' | 'label';
type Tone = 'default' | 'muted' | 'subtle' | 'primary' | 'onPrimary' | 'success' | 'warning';

const VARIANTS: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.display, ...typeScale.display },
  h1: { fontFamily: fonts.display, ...typeScale.h1 },
  h2: { fontFamily: fonts.display, ...typeScale.h2 },
  body: { fontFamily: fonts.body, ...typeScale.body },
  bodyStrong: { fontFamily: fonts.bodySemiBold, ...typeScale.body },
  small: { fontFamily: fonts.body, ...typeScale.bodySmall },
  caption: { fontFamily: fonts.body, ...typeScale.caption },
  label: {
    fontFamily: fonts.bodySemiBold,
    ...typeScale.caption,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
};

export interface AppTextProps extends TextProps {
  variant?: Variant;
  tone?: Tone;
  center?: boolean;
}

export function Text({ variant = 'body', tone = 'default', center, style, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  const color = {
    default: colors.text,
    muted: colors.textMuted,
    subtle: colors.textSubtle,
    primary: colors.primary,
    onPrimary: colors.onPrimary,
    success: colors.success,
    warning: colors.warning,
  }[tone];
  const isHeading = variant === 'display' || variant === 'h1' || variant === 'h2';
  return (
    <RNText
      accessibilityRole={isHeading ? 'header' : undefined}
      maxFontSizeMultiplier={isHeading ? 1.5 : 2}
      style={[VARIANTS[variant], { color }, center && { textAlign: 'center' }, style]}
      {...rest}
    />
  );
}
