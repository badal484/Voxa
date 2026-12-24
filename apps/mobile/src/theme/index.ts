import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ColorScheme } from '@voxa/shared';

export { fonts, motion, palette, radii, spacing, typeScale } from '@voxa/shared';
export type { ColorScheme };

export interface Theme {
  dark: boolean;
  colors: ColorScheme;
}

export function useTheme(): Theme {
  const dark = useColorScheme() === 'dark';
  return { dark, colors: dark ? darkColors : lightColors };
}

export { layoutFor, MAX_CONTENT_WIDTH, useLayout, type Layout } from './layout';
