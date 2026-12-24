import { useWindowDimensions } from 'react-native';

/** Designs are drawn at this width (a typical phone). */
export const BASE_WIDTH = 390;
export const BASE_HEIGHT = 844;
/** Content never gets wider than this, so tablets and unfolded phones read like a phone. */
export const MAX_CONTENT_WIDTH = 560;

export interface Layout {
  width: number;
  height: number;
  /** Width the content uses (the screen, up to MAX_CONTENT_WIDTH). */
  contentWidth: number;
  /** Small phones (iPhone SE, 320–359 pt Android phones) or short windows. */
  compact: boolean;
  /** Tablets, unfolded foldables and landscape: wider than a phone. */
  wide: boolean;
  /** Height is tight: landscape, split screen or a small phone. */
  short: boolean;
  /** The learner chose large text in system settings. */
  largeText: boolean;
  /** Scales a design size to this screen, between 80% and 120%. Big things also stay under a quarter of the height. */
  scale: (size: number) => number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function layoutFor(width: number, height: number, fontScale = 1): Layout {
  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const factor = clamp(
    Math.min(contentWidth / BASE_WIDTH, (height / BASE_HEIGHT) * 1.15),
    0.8,
    1.2,
  );
  const short = height < 640;
  return {
    width,
    height,
    contentWidth,
    compact: width < 360 || short,
    wide: width >= 600,
    short,
    largeText: fontScale >= 1.3,
    scale: (size) => {
      const s = Math.round(size * factor);
      return size >= 80 ? Math.min(s, Math.round(height * 0.24)) : s;
    },
  };
}

export function useLayout(): Layout {
  const { width, height, fontScale } = useWindowDimensions();
  return layoutFor(width, height, fontScale);
}
