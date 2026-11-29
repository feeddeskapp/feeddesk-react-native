import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { chatActions } from '../../chat/actions';
import type { ThreadMessage } from '../../chat/message-store';
import { offerFromPayload } from '../../retention/offer-service';
import type { ChatAttachment } from '../../types';
import { useObservable, useUi } from '../context';
import { OfferCard } from '../OfferCard';
import { Button, Card, IconButton, Loading, Message, Row, Txt } from '../primitives';

function useChatBoot() {
  const { client } = useUi();
  useEffect(() => {
    client.chat.connect();
    void client.chat.loadStatus();
    void client.chat.refreshConversations().catch(() => undefined);
  }, [client]);
}

function StatusLine() {
  const { client, t, theme } = useUi();
  const online = client.chat.status?.online;
  if (online === undefined) return null;
  return (
    <Row>
      <View style={[styles.dot, { backgroundColor: online ? theme.success : theme.textMuted }]} />
      <Txt variant="caption" muted style={styles.flex}>
        {t(online ? 'chat.subtitle.online' : 'chat.subtitle.offline')}
      </Txt>
    </Row>
  );
}

export function ChatHome(props: { onOpen(id: string | null): void }) {
  const { client, t, theme } = useUi();
  useObservable(client.chat);
  useChatBoot();
  const list = client.chat.conversations;
  return (
    <View style={styles.root}>
      <StatusLine />
      <Button label={t('chat.new')} onPress={() => props.onOpen(null)} />
      {!list.loaded ? (
        <Loading />
      ) : !list.items.length ? (
        <Message title={t('chat.empty.title')} message={t('chat.empty.message')} />
      ) : (
        list.items.map((c) => (
          <Card key={c.id} onPress={() => props.onOpen(c.id)} label={[c.subject || t('chat.title'), c.lastMessagePreview, c.unread ? t('a11y.unread', { count: c.unread }) : ''].filter(Boolean).join(', ')}>
            <Row>
              <View style={styles.flex}>
                <Txt variant="heading" numberOfLines={1}>
                  {c.subject || t('chat.title')}
                </Txt>
                <Txt muted numberOfLines={2}>
                  {c.lastMessagePreview ?? ''}
                </Txt>
              </View>
              {c.unread ? (
                <View style={[styles.unread, { backgroundColor: theme.accent }]}>
                  <Txt variant="label" color="#FFFFFF">
                    {String(c.unread)}
                  </Txt>
                </View>
              ) : null}
            </Row>
          </Card>
        ))
      )}
    </View>
  );
}

function Attachments({ items, mine }: { items: ChatAttachment[]; mine: boolean }) {
  const { theme } = useUi();
  return (
    <View style={styles.attachments}>
      {items.map((a) =>
        a.mimeType.startsWith('image/') ? (
          <Pressable key={a.id} accessibilityRole="imagebutton" accessibilityLabel={a.fileName ?? 'image'} onPress={() => void Linking.openURL(a.url).catch(() => undefined)}>
            <Image source={{ uri: a.url }} style={[styles.image, { borderRadius: theme.radius(10) }, a.width && a.height ? { aspectRatio: a.width / a.height } : null]} resizeMode="cover" />
          </Pressable>
        ) : (
          <Pressable key={a.id} accessibilityRole="link" onPress={() => void Linking.openURL(a.url).catch(() => undefined)}>
            <Txt color={mine ? theme.onBubbleMine : theme.brand} style={styles.underline}>
              {a.fileName ?? 'file'}
            </Txt>
          </Pressable>
        ),
      )}
    </View>
  );
}

function Bubble({ message, showRead, onRetry }: { message: ThreadMessage; showRead: boolean; onRetry(): void }) {
  const { client, t, theme, dir } = useUi();
  const offer = message.kind === 'offer' ? offerFromPayload(message.payload, message.offerId) : null;
  if (offer) return <OfferCard offer={offer} />;
  if (message.sender === 'system' || message.kind === 'system') {
    const p = message.payload ?? {};
    const text =
      p.event === 'converted'
        ? t(p.type === 'feature' ? 'chat.converted.feature' : 'chat.converted.bug')
        : p.event === 'closed'
          ? t('chat.closed')
          : p.event === 'reopened'
            ? t('chat.reopened')
            : (message.body ?? '');
    return (
      <Txt variant="caption" muted center>
        {text}
      </Txt>
    );
  }
  const mine = message.sender === 'end_user';
  const align = mine ? dir.end : dir.start;
  const actions = chatActions(message, client.tabs);
  const hasContent = Boolean(message.body) || message.attachments.length > 0;
  return (
    <View style={{ alignItems: align, gap: 2 }}>
      {!mine ? (
        <Txt variant="caption" muted>
          {message.senderName ?? t('chat.team')}
        </Txt>
      ) : null}
      {hasContent || !actions.length ? (
        <View style={[styles.bubble, { borderRadius: theme.radius(16), backgroundColor: mine ? theme.bubbleMine : theme.bubbleTheirs, opacity: message.local === 'sending' ? 0.7 : 1 }]}>
          {message.body ? <Txt color={mine ? theme.onBubbleMine : theme.text}>{message.body}</Txt> : null}
          {message.attachments.length ? <Attachments items={message.attachments} mine={mine} /> : null}
        </View>
      ) : null}
      {actions.length ? (
        <View style={[styles.actions, { alignItems: align }]}>
          {actions.map((action) => (
            <Button key={action.target} kind="secondary" label={t(action.labelKey)} onPress={() => client.show(action.type ?? action.tab)} style={styles.action} />
          ))}
        </View>
      ) : null}
      {message.local === 'failed' ? (
        <Pressable accessibilityRole="button" onPress={onRetry}>
          <Txt variant="caption" color={theme.danger}>
            {t('error.generic')} · {t('action.retry')}
          </Txt>
        </Pressable>
      ) : showRead ? (
        <Txt variant="caption" muted>
          {t('chat.read')}
        </Txt>
      ) : null}
    </View>
  );
}

export function ChatThread(props: { conversationId: string | null; onCreated(id: string): void }) {
  const { client, t, theme, dir } = useUi();
  useObservable(client.chat);
  useChatBoot();
  const chat = client.chat;
  const { conversationId } = props;
  const [text, setText] = useState('');
  const [pending, setPending] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  useEffect(() => {
    if (!conversationId) return;
    chat.setActive(conversationId);
    void chat.loadLatest(conversationId).then(() => chat.markRead(conversationId)).catch(() => undefined);
    return () => chat.setActive(null);
  }, [chat, conversationId]);

  const store = conversationId ? chat.thread(conversationId) : null;
  const messages = store?.messages ?? [];
  const lastReadMine = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.sender === 'end_user' && !m.local) return m.readAt ? m.id : null;
    }
    return null;
  }, [messages, chat.version()]);
  const data = useMemo(() => messages.slice().reverse(), [messages, chat.version()]);
  const conversation = conversationId ? chat.conversations.get(conversationId) : undefined;
  const typing = conversationId ? chat.typingName(conversationId) : null;

  const attach = async () => {
    const pick = client.config.pickAttachment;
    if (!pick) return;
    try {
      const file = await pick();
      if (!file) return;
      setUploading(true);
      setError(null);
      const uploaded = await chat.upload(file);
      setPending((list) => [...list, uploaded]);
    } catch {
      setError(t('chat.attachmentFailed'));
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body && !pending.length) return;
    setError(null);
    const attachments = pending;
    setText('');
    setPending([]);
    try {
      if (!conversationId) {
        setSending(true);
        const id = await chat.startConversation(body, attachments);
        props.onCreated(id);
      } else {
        await chat.send(conversationId, body, attachments);
      }
    } catch {
      if (!conversationId) {
        setText(body);
        setPending(attachments);
      }
      setError(t('error.generic'));
    } finally {
      setSending(false);
    }
  };

  const loadOlder = async () => {
    if (!conversationId || loadingOlder || !store?.hasMore) return;
    setLoadingOlder(true);
    await chat.loadOlder(conversationId).catch(() => false);
    setLoadingOlder(false);
  };

  return (
    <View style={styles.thread}>
      <StatusLine />
      {conversationId && store && !store.loaded ? (
        <Loading />
      ) : (
        <FlatList
          inverted
          style={styles.flex}
          contentContainerStyle={styles.messages}
          data={data}
          keyExtractor={(m) => m.id}
          onEndReachedThreshold={0.2}
          onEndReached={() => void loadOlder()}
          ListFooterComponent={loadingOlder ? <ActivityIndicator color={theme.brand} /> : undefined}
          ListEmptyComponent={!conversationId ? <Txt muted center>{t('chat.empty.message')}</Txt> : undefined}
          ListHeaderComponent={
            typing ? (
              <Txt variant="caption" muted>
                {typing.name ? t('chat.typing', { name: typing.name }) : t('chat.typingTeam')}
              </Txt>
            ) : undefined
          }
          renderItem={({ item }) => (
            <Bubble message={item} showRead={item.id === lastReadMine} onRetry={() => conversationId && void chat.send(conversationId, item.body ?? '', item.attachments, item).catch(() => undefined)} />
          )}
        />
      )}
      {conversation?.status === 'closed' ? (
        <Txt variant="caption" muted center>
          {t('chat.closed')}
        </Txt>
      ) : null}
      {pending.length ? (
        <Row style={styles.pendingRow}>
          {pending.map((a) => (
            <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={t('screenshot.remove')} onPress={() => setPending((list) => list.filter((x) => x.id !== a.id))}>
              <Txt variant="caption" color={theme.brand}>
                {(a.fileName ?? 'file') + ' ×'}
              </Txt>
            </Pressable>
          ))}
        </Row>
      ) : null}
      {error ? <Txt color={theme.danger}>{error}</Txt> : null}
      <Row style={[styles.composer, { borderRadius: theme.radius(22), borderColor: theme.border, backgroundColor: theme.surface }]}>
        {client.config.pickAttachment ? (
          uploading ? <ActivityIndicator color={theme.brand} /> : <IconButton glyph="+" label={t('chat.attach')} onPress={() => void attach()} color={theme.brand} />
        ) : null}
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (conversationId && v) chat.typing(conversationId);
          }}
          placeholder={t('chat.placeholder')}
          placeholderTextColor={theme.textMuted}
          accessibilityLabel={t('chat.placeholder')}
          multiline
          maxLength={5000}
          maxFontSizeMultiplier={1.8}
          style={[styles.input, { color: theme.text, fontFamily: theme.fontFamily, textAlign: dir.textAlign, writingDirection: dir.writingDirection }]}
        />
        {sending ? <ActivityIndicator color={theme.brand} /> : <IconButton glyph={dir.rtl ? '◀' : '▶'} label={t('action.send')} onPress={() => void send()} color={theme.brand} />}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  thread: { flex: 1, gap: 8 },
  messages: { gap: 10, paddingVertical: 8 },
  flex: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  unread: { minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  bubble: { maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  attachments: { gap: 6 },
  actions: { gap: 6, maxWidth: '82%' },
  action: { alignSelf: 'stretch' },
  image: { width: 200, height: undefined, aspectRatio: 1 },
  underline: { textDecorationLine: 'underline' },
  pendingRow: { flexWrap: 'wrap' },
  composer: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, alignItems: 'flex-end' },
  input: { flex: 1, minHeight: 40, maxHeight: 120, fontSize: 15, paddingVertical: 8 },
});
