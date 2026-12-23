import { useRef } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { fonts, radii, useTheme } from '../theme';
import { Text } from './Text';

interface Props {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  error?: boolean;
  autoFocus?: boolean;
}

/**
 * Six boxes backed by one hidden input, so paste and SMS/email autofill
 * (textContentType="oneTimeCode" / autoComplete="sms-otp") work naturally.
 */
export function CodeInput({ value, onChange, length = 6, error, autoFocus = true }: Props) {
  const { colors } = useTheme();
  const input = useRef<TextInputInstance>(null);
  return (
    <Pressable
      onPress={() => input.current?.focus()}
      accessibilityLabel="Code"
      accessibilityHint="Enter the 6-digit code"
    >
      <View style={styles.row}>
        {Array.from({ length }, (_, i) => {
          const active = i === Math.min(value.length, length - 1);
          return (
            <View
              key={i}
              style={[
                styles.box,
                {
                  backgroundColor: colors.surface,
                  borderColor: error ? colors.warning : active ? colors.primary : colors.line,
                  borderWidth: active || error ? 2 : 1,
                },
              ]}
            >
              <Text style={{ fontFamily: fonts.display, fontSize: 26 }}>{value[i] ?? ''}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus={autoFocus}
        caretHidden
        style={styles.hidden}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1,
    height: 60,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },
});
