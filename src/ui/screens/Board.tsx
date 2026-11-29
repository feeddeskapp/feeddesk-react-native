import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BoardItem, BoardItemDetail } from '../../types';
import { useObservable, useUi } from '../context';
import { Button, Card, Chip, Field, Loading, Message, Row, Txt } from '../primitives';

function VoteButton({ item }: { item: BoardItem }) {
  const { client, t, theme } = useUi();
  useObservable(client.board);
  const state = client.board.voteState(item);
  const locked = state.mine && state.voted;
  const pending = client.board.isPending(item.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${state.voted ? t('board.voted') : t('board.vote')}, ${t('board.votes', { count: state.voteCount })}`}
      accessibilityState={{ selected: state.voted, disabled: locked || pending }}
      disabled={locked || pending}
      onPress={() => void client.board.toggleVote(item).catch(() => undefined)}
      style={[styles.vote, { borderRadius: theme.radius(12), borderColor: state.voted ? theme.brand : theme.border, backgroundColor: state.voted ? theme.brand : theme.background }]}
    >
      <Text style={{ color: state.voted ? theme.onBrand : theme.text, fontSize: 12 }}>▲</Text>
      <Text maxFontSizeMultiplier={1.5} style={{ color: state.voted ? theme.onBrand : theme.text, fontFamily: theme.fontFamily, fontWeight: '700' }}>
        {state.voteCount}
      </Text>
    </Pressable>
  );
}

export function BoardList(props: { onOpen(id: string): void; onNew(): void }) {
  const { client, t } = useUi();
  useObservable(client.board);
  const board = client.board;
  const [q, setQ] = useState(board.q);

  useEffect(() => {
    if (!board.loaded && !board.loading) void board.reload().catch(() => undefined);
  }, [board]);

  useEffect(() => {
    if (q === board.q) return;
    const timer = setTimeout(() => void board.reload({ q }).catch(() => undefined), 350);
    return () => clearTimeout(timer);
  }, [q, board]);

  return (
    <View style={styles.root}>
      <Txt muted>{t('board.subtitle')}</Txt>
      <Row>
        <Chip label={t('board.sort.votes')} selected={board.sort === 'votes'} onPress={() => void board.reload({ sort: 'votes' })} />
        <Chip label={t('board.sort.newest')} selected={board.sort === 'newest'} onPress={() => void board.reload({ sort: 'newest' })} />
      </Row>
      <Field placeholder={t('board.search')} value={q} onChangeText={setQ} returnKeyType="search" />
      <Button label={t('board.new')} onPress={props.onNew} kind="secondary" />
      {board.error && !board.items.length ? (
        <Message title={t('error.generic')} action={{ label: t('action.retry'), onPress: () => void board.reload() }} />
      ) : !board.loaded ? (
        <Loading />
      ) : !board.items.length ? (
        <Message title={t('board.empty.title')} message={t('board.empty.message')} />
      ) : (
        <View style={styles.list}>
          {board.items.map((item) => (
            <Card key={item.id} onPress={() => props.onOpen(item.id)} label={item.title ?? ''}>
              <Row style={styles.itemRow} gap={12}>
                <VoteButton item={item} />
                <View style={styles.flex}>
                  <Txt variant="heading" numberOfLines={2}>
                    {item.title ?? `#${item.number}`}
                  </Txt>
                  <Row gap={10}>
                    <Txt variant="caption" muted>
                      {t(`status.${item.status}`)}
                    </Txt>
                    {item.commentCount ? (
                      <Txt variant="caption" muted>
                        {t('board.comments', { count: item.commentCount })}
                      </Txt>
                    ) : null}
                    {item.mine ? (
                      <Txt variant="caption" muted>
                        {t('board.mine')}
                      </Txt>
                    ) : null}
                  </Row>
                </View>
              </Row>
            </Card>
          ))}
        </View>
      )}
      {board.hasMore ? <Button kind="ghost" label={board.loading ? t('action.sending') : '…'} onPress={() => void board.loadMore()} /> : null}
    </View>
  );
}

export function BoardDetail(props: { id: string }) {
  const { client, t, theme } = useUi();
  useObservable(client.board);
  const [item, setItem] = useState<BoardItemDetail | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    client.board
      .loadItem(props.id)
      .then((detail) => alive && setItem(detail))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [client, props.id]);

  if (failed) return <Message title={t('error.generic')} />;
  if (!item) return <Loading />;
  const live = client.board.find(item.id) ?? item;
  return (
    <View style={styles.root}>
      <Row gap={12} style={styles.itemRow}>
        <VoteButton item={{ ...item, ...live }} />
        <View style={styles.flex}>
          <Txt variant="title">{item.title ?? `#${item.number}`}</Txt>
          <Txt variant="caption" muted>
            {t(`status.${item.status}`)}
          </Txt>
        </View>
      </Row>
      {item.description ? <Txt>{item.description}</Txt> : null}
      {item.comments.map((c) => (
        <Card key={c.id} style={c.fromTeam ? { borderColor: theme.brand } : undefined}>
          <Txt variant="label">{c.fromTeam ? t('board.teamReply') : (c.authorName ?? '')}</Txt>
          <Txt>{c.body}</Txt>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  vote: { width: 52, minHeight: 52, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  itemRow: { alignItems: 'flex-start' },
  flex: { flex: 1, gap: 4 },
  list: { gap: 10 },
});
