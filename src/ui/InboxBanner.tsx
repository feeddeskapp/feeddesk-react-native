import { Platform, StyleSheet, View } from 'react-native';
import { linkOf } from '../inbox/inbox-state';
import { useObservable, useUi } from './context';
import { Button, Row, Txt } from './primitives';

export function InboxBanner() {
  const { client, t, theme } = useUi();
  useObservable(client.inbox);
  const item = client.inbox.banner();
  if (!item) return null;
  const open = () => {
    void client.inbox.markSeen([item.id]);
    const link = linkOf(item);
    if (item.deepLink && client.handleDeepLink(item.deepLink)) return;
    if (link) client.handleDeepLink(`feeddesk://${link.type}${link.id ? `/${encodeURIComponent(link.id)}` : ''}`);
  };
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View accessibilityRole="alert" accessibilityLabel={`${t('a11y.new')}: ${item.title}`} style={[styles.banner, { backgroundColor: theme.surface, borderColor: theme.border, shadowColor: '#000' }]}>
        <Txt variant="heading" numberOfLines={2}>
          {item.title}
        </Txt>
        {item.body ? (
          <Txt muted numberOfLines={3}>
            {item.body}
          </Txt>
        ) : null}
        <Row>
          <Button kind="ghost" label={t('inbox.dismiss')} onPress={() => void client.inbox.markSeen([item.id])} style={styles.flex} />
          <Button label={t('inbox.open')} onPress={open} style={styles.flex} />
        </Row>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, bottom: Platform.OS === 'ios' ? 40 : 20 },
  banner: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 6, shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  flex: { flex: 1 },
});
