import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { MyFeedbackDetail, MyFeedbackItem } from '../../types';
import { useUi } from '../context';
import { Card, Loading, Message, Row, Txt } from '../primitives';

export function MyFeedbackList(props: { onOpen(id: string): void }) {
  const { client, t } = useUi();
  const [items, setItems] = useState<MyFeedbackItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    client.myFeedback
      .list()
      .then((list) => alive && setItems(list))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [client, attempt]);

  if (failed) return <Message title={t('error.generic')} action={{ label: t('action.retry'), onPress: () => setAttempt((n) => n + 1) }} />;
  if (!items) return <Loading />;
  if (!items.length) return <Message title={t('myFeedback.title')} message={t('myFeedback.empty')} />;
  return (
    <View style={styles.root}>
      {items.map((item) => (
        <Card key={item.id} onPress={() => props.onOpen(item.id)} label={item.title ?? item.preview}>
          <Txt variant="heading" numberOfLines={2}>
            {item.title || item.preview || `#${item.number}`}
          </Txt>
          <Row gap={10}>
            <Txt variant="caption" muted>
              {t(`type.${item.type}.title`)}
            </Txt>
            <Txt variant="caption" muted>
              {t(`status.${item.status}`)}
            </Txt>
            {item.replyCount ? (
              <Txt variant="caption" muted>
                {t('myFeedback.replies', { count: item.replyCount })}
              </Txt>
            ) : null}
          </Row>
        </Card>
      ))}
    </View>
  );
}

export function MyFeedbackView(props: { id: string }) {
  const { client, t, theme } = useUi();
  const [item, setItem] = useState<MyFeedbackDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    client.myFeedback
      .item(props.id)
      .then((detail) => alive && setItem(detail))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [client, props.id]);

  if (failed) return <Message title={t('error.generic')} />;
  if (!item) return <Loading />;
  return (
    <View style={styles.root}>
      <Txt variant="title">{item.title || `#${item.number}`}</Txt>
      <Txt variant="caption" muted>
        {t(`type.${item.type}.title`)} · {t(`status.${item.status}`)}
        {item.roadmapItem ? ` · ${t(`roadmap.${item.roadmapItem.status}`)}` : ''}
      </Txt>
      <Txt>{item.message}</Txt>
      {item.comments.map((c) => (
        <Card key={c.id} style={c.fromTeam ? { borderColor: theme.brand } : undefined}>
          <Txt variant="label">{c.fromTeam ? t('board.teamReply') : (c.authorName ?? t('chat.you'))}</Txt>
          <Txt>{c.body}</Txt>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
});
