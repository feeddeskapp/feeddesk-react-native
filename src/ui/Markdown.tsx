import { Fragment, useMemo, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { parseMarkdown, type InlineNode } from '../markdown/markdown';
import { useUi } from './context';

function Inline({ nodes }: { nodes: InlineNode[] }): ReactNode {
  const { theme } = useUi();
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return <Fragment key={i}>{n.text}</Fragment>;
      case 'strong':
        return (
          <Text key={i} style={styles.strong}>
            <Inline nodes={n.children} />
          </Text>
        );
      case 'em':
        return (
          <Text key={i} style={styles.em}>
            <Inline nodes={n.children} />
          </Text>
        );
      case 'del':
        return (
          <Text key={i} style={styles.del}>
            <Inline nodes={n.children} />
          </Text>
        );
      case 'code':
        return (
          <Text key={i} style={[styles.code, { backgroundColor: theme.surfaceAlt }]}>
            {n.text}
          </Text>
        );
      case 'link':
        return (
          <Text key={i} accessibilityRole="link" style={{ color: theme.brand, textDecorationLine: 'underline' }} onPress={() => void Linking.openURL(n.url).catch(() => undefined)}>
            <Inline nodes={n.children} />
          </Text>
        );
    }
  });
}

export function Markdown({ source }: { source: string }) {
  const { theme, dir } = useUi();
  const blocks = useMemo(() => parseMarkdown(source), [source]);
  const base = { color: theme.text, fontFamily: theme.fontFamily, textAlign: dir.textAlign, writingDirection: dir.writingDirection } as const;
  const lines = (list: InlineNode[][]) =>
    list.map((line, i) => (
      <Fragment key={i}>
        {i > 0 ? '\n' : null}
        <Inline nodes={line} />
      </Fragment>
    ));
  return (
    <View style={styles.root}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return (
              <Text key={i} accessibilityRole="header" maxFontSizeMultiplier={1.8} style={[base, styles.heading, { fontSize: Math.max(15, 21 - b.level * 2) }]}>
                <Inline nodes={b.children} />
              </Text>
            );
          case 'paragraph':
            return (
              <Text key={i} maxFontSizeMultiplier={1.8} style={[base, styles.body]}>
                {lines(b.lines)}
              </Text>
            );
          case 'quote':
            return (
              <View key={i} style={[styles.quote, { borderColor: theme.border }]}>
                <Text maxFontSizeMultiplier={1.8} style={[base, styles.body, { color: theme.textMuted }]}>
                  {lines(b.lines)}
                </Text>
              </View>
            );
          case 'list':
            return (
              <View key={i} style={styles.list}>
                {b.items.map((item, j) => (
                  <View key={j} style={{ flexDirection: dir.row, gap: 6 }}>
                    <Text style={[base, styles.body]}>{b.ordered ? `${j + 1}.` : '•'}</Text>
                    <Text maxFontSizeMultiplier={1.8} style={[base, styles.body, styles.flex]}>
                      <Inline nodes={item} />
                    </Text>
                  </View>
                ))}
              </View>
            );
          case 'code':
            return (
              <View key={i} style={[styles.pre, { backgroundColor: theme.surfaceAlt, borderRadius: theme.radius(8) }]}>
                <Text style={[styles.code, { color: theme.text }]}>{b.text}</Text>
              </View>
            );
          case 'rule':
            return <View key={i} style={[styles.rule, { backgroundColor: theme.border }]} />;
        }
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  heading: { fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  del: { textDecorationLine: 'line-through' },
  code: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 13 },
  quote: { borderLeftWidth: 3, paddingHorizontal: 10 },
  list: { gap: 4 },
  pre: { padding: 10 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  flex: { flex: 1 },
});
