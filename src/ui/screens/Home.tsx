import { ScrollView, StyleSheet, View } from 'react-native';
import type { FeedbackType, TabId } from '../../types';
import { useObservable, useUi } from '../context';
import { Card, Chip, Row, Txt } from '../primitives';
import { BoardList } from './Board';
import { ChatHome } from './Chat';
import { Changelog, Roadmap } from './Content';

const TYPES: FeedbackType[] = ['bug', 'feature', 'general'];
const GLYPHS: Record<FeedbackType, string> = { bug: '⚠', feature: '✦', general: '★' };

function FeedbackHome() {
  const { client, t, theme } = useUi();
  return (
    <View style={styles.list}>
      <Txt variant="title">{t('home.title')}</Txt>
      <Txt muted>{t('home.subtitle')}</Txt>
      {TYPES.map((type) => (
        <Card key={type} onPress={() => client.navigator.push({ name: 'feedback', type })} label={t(`type.${type}.title`)}>
          <Row gap={12}>
            <View style={[styles.glyph, { backgroundColor: theme.surfaceAlt }]}>
              <Txt variant="heading" color={theme.brand}>
                {GLYPHS[type]}
              </Txt>
            </View>
            <View style={styles.flex}>
              <Txt variant="heading">{t(`type.${type}.title`)}</Txt>
              <Txt muted>{t(`type.${type}.description`)}</Txt>
            </View>
          </Row>
        </Card>
      ))}
      <Card onPress={() => client.navigator.push({ name: 'myFeedback' })} label={t('myFeedback.title')}>
        <Txt variant="heading" color={theme.brand}>
          {t('myFeedback.title')}
        </Txt>
      </Card>
    </View>
  );
}

export function Tabs(props: { tab: TabId }) {
  const { client, t } = useUi();
  useObservable(client.unread);
  useObservable(client.session.config);
  const tabs = client.tabs;
  if (tabs.length < 2) return null;
  const chatBadge = client.chat.conversations.loaded ? client.chat.unread() : client.inbox.unreadChat();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
      {tabs.map((tab) => (
        <Chip key={tab} label={t(`tab.${tab}`)} selected={props.tab === tab} badge={tab === 'chat' ? chatBadge : undefined}
          badgeLabel={tab === 'chat' && chatBadge ? t('a11y.unread', { count: chatBadge }) : undefined} onPress={() => client.navigator.setTab(tab)} />
      ))}
    </ScrollView>
  );
}

export function HomeContent(props: { tab: TabId }) {
  const { client } = useUi();
  switch (props.tab) {
    case 'board':
      return <BoardList onOpen={(id) => client.navigator.push({ name: 'boardItem', id })} onNew={() => client.navigator.push({ name: 'feedback', type: 'feature' })} />;
    case 'roadmap':
      return <Roadmap />;
    case 'changelog':
      return <Changelog />;
    case 'chat':
      return <ChatHome onOpen={(conversationId) => client.navigator.push({ name: 'thread', conversationId })} />;
    default:
      return <FeedbackHome />;
  }
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  glyph: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  tabBar: { flexGrow: 0, flexShrink: 0 },
  tabs: { gap: 8, paddingHorizontal: 16, paddingBottom: 10, alignItems: 'center' },
});
