import { useNavigation } from '@react-navigation/native';
import { Text as RNText } from 'react-native';
import { Text } from '../../components/Text';
import { en } from '../../i18n/en';

type TextProps = React.ComponentProps<typeof Text>;

/** Text whose English words can each be tapped to look them up. */
export function TappableText({
  children,
  ...rest
}: Omit<TextProps, 'children'> & { children: string }) {
  const navigation = useNavigation();
  const parts = children.split(/([A-Za-z][A-Za-z'’-]*)/);
  return (
    <Text {...rest}>
      {parts.map((part, i) =>
        i % 2 === 1 && part.length > 1 ? (
          <RNText
            key={i}
            accessibilityRole="button"
            accessibilityLabel={en.word.lookUp(part)}
            onPress={() => navigation.navigate('Word', { word: part })}
            suppressHighlighting={false}
          >
            {part}
          </RNText>
        ) : (
          part
        ),
      )}
    </Text>
  );
}
