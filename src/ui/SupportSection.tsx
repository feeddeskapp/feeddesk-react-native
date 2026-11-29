import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { TabId } from '../types';
import { useObservable } from './context';
import { useFeedDeskClient, useStandaloneUi } from './hooks';

const MAX_SCALE = 1.8;

const GLYPHS: Record<TabId, string> = { feedback: '✎', board: '▲', roadmap: '◇', changelog: '✧', chat: '✉' };

export interface FeedDeskSupportSectionProps {
  tabs?: TabId[];
  title?: string;
  showTitle?: boolean;
  showDescriptions?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function FeedDeskSupportSection(props: FeedDeskSupportSectionProps) {
  const client = useFeedDeskClient();
  useObservable(client?.unread);
  useObservable(client?.session.config);
  const ui = useStandaloneUi(client);
  if (!client || !ui) return null;
  const rows = client.supportTabs(props.tabs);
  if (!rows.length) return null;
  const { t, theme, dir } = ui;
  const text = { textAlign: dir.textAlign, writingDirection: dir.writingDirection, fontFamily: theme.fontFamily } as const;
  const showDescriptions = props.showDescriptions !== false;
  const unread = client.chatUnread;
  return (
    <View style={[styles.section, props.style]}>
      {props.showTitle === false ? null : (
        <Text accessibilityRole="header" maxFontSizeMultiplier={MAX_SCALE} style={[styles.header, text, { color: theme.textMuted }]}>
          {props.title ?? t('support.title')}
        </Text>
      )}
      <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius(12) }]}>
        {rows.map((tab, index) => {
          const title = t(`tab.${tab}`);
          const description = t(`support.${tab}.description`);
          const badge = tab === 'chat' ? unread : 0;
          return (
            <Pressable
              key={tab}
              accessibilityRole="button"
              accessibilityLabel={title}
              accessibilityHint={showDescriptions ? description : undefined}
              accessibilityValue={badge > 0 ? { text: t('a11y.unread', { count: badge }) } : undefined}
              onPress={() => client.show(tab, { exclusive: true })}
              style={({ pressed }) => [
                styles.row,
                { flexDirection: dir.row, backgroundColor: pressed ? theme.surfaceAlt : 'transparent' },
                index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border } : null,
              ]}
            >
              <View style={[styles.icon, { backgroundColor: theme.surfaceAlt, borderRadius: theme.radius(8) }]}>
                <Text maxFontSizeMultiplier={1.4} style={[styles.glyph, { color: theme.brand }]}>
                  {GLYPHS[tab]}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.title, text, { color: theme.text }]}>
                  {title}
                </Text>
                {showDescriptions ? (
                  <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.description, text, { color: theme.textMuted }]}>
                    {description}
                  </Text>
                ) : null}
              </View>
              {badge > 0 ? (
                <View importantForAccessibility="no-hide-descendants" style={[styles.badge, { backgroundColor: theme.accent }]}>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.badgeText, { fontFamily: theme.fontFamily }]}>
                    {badge > 99 ? '99+' : badge}
                  </Text>
                </View>
              ) : null}
              <Text importantForAccessibility="no" maxFontSizeMultiplier={1.4} style={[styles.chevron, { color: theme.textMuted }]}>
                {dir.rtl ? '‹' : '›'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  header: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  group: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14, paddingVertical: 10 },
  icon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 16, fontWeight: '600' },
  flex: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '500' },
  description: { fontSize: 13, lineHeight: 18 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  chevron: { fontSize: 22, fontWeight: '400' },
});
