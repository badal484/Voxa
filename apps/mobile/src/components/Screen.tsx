import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MAX_CONTENT_WIDTH, spacing, useLayout, useTheme } from '../theme';

interface Props {
  children: React.ReactNode;
  /** Pinned to the bottom, above the keyboard (primary actions). */
  footer?: React.ReactNode;
  scroll?: boolean;
  style?: ViewStyle;
  edges?: Array<'top' | 'bottom'>;
}

export function Screen({
  children,
  footer,
  scroll = true,
  style,
  edges = ['top', 'bottom'],
}: Props) {
  const { colors } = useTheme();
  const layout = useLayout();
  // Short windows (landscape, split screen) and very large text need to scroll, whatever the screen asked for.
  const scrolls = scroll || layout.short || layout.largeText;
  const pad = { paddingHorizontal: layout.compact ? spacing.md : spacing.lg };
  const body = scrolls ? (
    <ScrollView
      contentContainerStyle={[styles.content, styles.column, pad, style]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.column, styles.fill, pad, style]}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {body}
        {footer ? <View style={[styles.footer, styles.column, pad]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Centred, phone-width column on tablets and unfolded foldables.
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    paddingTop: spacing.xs,
    gap: spacing.xs,
  },
});
