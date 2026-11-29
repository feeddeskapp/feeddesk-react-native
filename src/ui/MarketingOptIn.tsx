import { StyleSheet, Switch, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useObservable } from './context';
import { useFeedDeskClient, useStandaloneUi } from './hooks';

export function FeedDeskMarketingOptIn(props: { style?: StyleProp<ViewStyle>; onChange?: (optIn: boolean) => void }) {
  const client = useFeedDeskClient();
  useObservable(client?.marketingOptIn);
  const ui = useStandaloneUi(client);
  if (!client || !ui) return null;
  const { t, theme, dir } = ui;
  const value = client.marketingOptIn.value === true;
  const text = { color: theme.text, fontFamily: theme.fontFamily, textAlign: dir.textAlign, writingDirection: dir.writingDirection } as const;
  return (
    <View style={[styles.row, { flexDirection: dir.row }, props.style]}>
      <View style={styles.flex}>
        <Text maxFontSizeMultiplier={1.8} style={[styles.title, text]}>
          {t('marketing.title')}
        </Text>
        <Text maxFontSizeMultiplier={1.8} style={[styles.description, text, { color: theme.textMuted }]}>
          {t('marketing.description')}
        </Text>
      </View>
      <Switch
        accessibilityLabel={t('marketing.title')}
        accessibilityHint={t('marketing.description')}
        value={value}
        trackColor={{ true: theme.brand, false: theme.border }}
        onValueChange={(next) => {
          void client.setMarketingOptIn(next);
          props.onChange?.(next);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  flex: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  description: { fontSize: 13, lineHeight: 18 },
});
