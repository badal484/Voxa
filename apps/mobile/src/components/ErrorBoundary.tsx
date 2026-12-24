import { Component, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { en } from '../i18n/en';
import { reportError } from '../services/crash';
import { spacing } from '../theme';
import { Button } from './Button';
import { Text } from './Text';

interface State {
  failed: boolean;
}

/** If a screen crashes: a calm message and a way back, instead of a blank app. Reported once. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    reportError(error, 'render');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.root} accessibilityLiveRegion="assertive">
        <Text variant="h2" center>
          {en.crash.title}
        </Text>
        <Text tone="muted" center>
          {en.crash.body}
        </Text>
        <Button label={en.crash.retry} onPress={() => this.setState({ failed: false })} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
});
