import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { TextField } from '../../components/TextField';
import { en } from '../../i18n/en';
import { api } from '../../services/api';
import { friendlyMessage } from '../../services/api/errors';
import { spacing } from '../../theme';

export function RedeemCodeScreen() {
  const navigation = useNavigation();
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api.redeemCode(code.trim());
      qc.setQueryData(['billing'], r.entitlement);
      Alert.alert(en.redeem.title, en.redeem.success(en.plan[r.plan], r.days));
      navigation.goBack();
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <Text variant="h1">{en.redeem.title}</Text>
        <Text tone="muted">{en.redeem.subtitle}</Text>
      </View>
      <TextField
        label={en.redeem.label}
        placeholder={en.redeem.placeholder}
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        error={error}
        onSubmitEditing={submit}
        returnKeyType="done"
      />
      <Button
        label={en.redeem.submit}
        loading={busy}
        disabled={code.trim().length < 3}
        onPress={submit}
      />
      <Button kind="ghost" label={en.common.back} onPress={() => navigation.goBack()} />
    </Screen>
  );
}
