import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ChangelogEntry, RoadmapColumn } from '../../types';
import { useUi } from '../context';
import { Markdown } from '../Markdown';
import { Card, Loading, Message, Row, Txt } from '../primitives';

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const run = useCallback(() => {
    setFailed(false);
    load()
      .then(setData)
      .catch(() => setFailed(true));
  }, [load]);
  useEffect(run, [run]);
  return { data, failed, retry: run };
}

function formatDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function Roadmap() {
  const { client, t, theme } = useUi();
  const load = useCallback(() => client.content.roadmap(), [client]);
  const { data, failed, retry } = useLoad<RoadmapColumn[]>(load);
  if (failed) return <Message title={t('error.generic')} action={{ label: t('action.retry'), onPress: retry }} />;
  if (!data) return <Loading />;
  if (!data.some((c) => c.items.length)) return <Message title={t('roadmap.empty')} />;
  return (
    <View style={styles.root}>
      {data.map((column) => (
        <View key={column.status} style={styles.column}>
          <Row>
            <View style={[styles.dot, { backgroundColor: column.status === 'released' ? theme.success : column.status === 'in_progress' ? theme.accent : theme.brand }]} />
            <Txt variant="heading">{t(`roadmap.${column.status}`)}</Txt>
            <Txt muted>{column.items.length}</Txt>
          </Row>
          {column.items.map((item) => (
            <Card key={item.id}>
              <Txt variant="heading">{item.title}</Txt>
              {item.description ? (
                <Txt muted numberOfLines={4}>
                  {item.description}
                </Txt>
              ) : null}
              <Txt variant="caption" muted>
                {t('board.votes', { count: item.voteCount })}
              </Txt>
            </Card>
          ))}
        </View>
      ))}
    </View>
  );
}

export function Changelog() {
  const { client, t } = useUi();
  const load = useCallback(() => client.content.changelog(), [client]);
  const { data, failed, retry } = useLoad<ChangelogEntry[]>(load);
  if (failed) return <Message title={t('error.generic')} action={{ label: t('action.retry'), onPress: retry }} />;
  if (!data) return <Loading />;
  if (!data.length) return <Message title={t('changelog.empty')} />;
  return (
    <View style={styles.root}>
      {data.map((entry) => (
        <Card key={entry.id}>
          <Txt variant="heading">{entry.title}</Txt>
          <Txt variant="caption" muted>
            {[entry.version ? t('changelog.version', { version: entry.version }) : '', formatDate(entry.publishedAt, client.languageTag)].filter(Boolean).join(' · ')}
          </Txt>
          <Markdown source={entry.body} />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  column: { gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
