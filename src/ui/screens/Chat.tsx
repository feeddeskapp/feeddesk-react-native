import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { chatActions } from '../../chat/actions';
import { startsConversation, type ThreadMessage } from '../../chat/message-store';
import { offerFromPayload } from '../../retention/offer-service';
import type { ChatAttachment } from '../../types';
import { useObservable, useUi } from '../context';
import { formatDate } from '../dates';
import { OfferCard } from '../OfferCard';
import { Button, IconButton, Loading, Row, Txt } from '../primitives';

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

function ConversationDivider({ createdAt }: { createdAt: string }) {
  const { client, theme } = useUi();
  return (
    <Row style={styles.divider}>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <Txt variant="caption" muted>
        {formatDate(createdAt, client.languageTag)}
      </Txt>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
    </Row>
  );
}

export function ChatThread() {
  const { client, t, theme, dir } = useUi();
  useObservable(client.chat);
  const chat = client.chat;
  const [text, setText] = useState('');
  const [pending, setPending] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  useEffect(() => {
    chat.connect();
    void chat.loadStatus();
    chat.setActive(true);
    void chat.loadLatest().then(() => chat.markRead()).catch(() => undefined);
    return () => chat.setActive(false);
  }, [chat]);

  const store = chat.thread;
  const messages = store.messages;
  const lastReadMine = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]!;
      if (m.sender === 'end_user' && !m.local) return m.readAt ? m.id : null;
    }
    return null;
  }, [messages, chat.version()]);
  const data = useMemo(() => messages.map((message, index) => ({ message, divider: startsConversation(messages, index) })).reverse(), [messages, chat.version()]);
  const typing = chat.typingName();
  const enabled = chat.status?.enabled !== false;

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
      await chat.send(body, attachments);
    } catch {
      setError(t('error.generic'));
    }
  };

  const loadOlder = async () => {
    if (loadingOlder || !store.hasMore) return;
    setLoadingOlder(true);
    await chat.loadOlder().catch(() => false);
    setLoadingOlder(false);
  };

  return (
    <View style={styles.thread}>
      <StatusLine />
      {!store.loaded ? (
        <Loading />
      ) : (
        <FlatList
          inverted
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          contentContainerStyle={styles.messages}
          data={data}
          keyExtractor={(item) => item.message.id}
          onEndReachedThreshold={0.2}
          onEndReached={() => void loadOlder()}
          ListFooterComponent={loadingOlder ? <ActivityIndicator color={theme.brand} /> : undefined}
          ListEmptyComponent={<Txt muted center>{t('chat.empty.message')}</Txt>}
          ListHeaderComponent={
            typing ? (
              <Txt variant="caption" muted>
                {typing.name ? t('chat.typing', { name: typing.name }) : t('chat.typingTeam')}
              </Txt>
            ) : undefined
          }
          renderItem={({ item: { message, divider } }) => (
            <View style={styles.item}>
              {divider ? <ConversationDivider createdAt={message.createdAt} /> : null}
              <Bubble message={message} showRead={message.id === lastReadMine} onRetry={() => void chat.send(message.body ?? '', message.attachments, message).catch(() => undefined)} />
            </View>
          )}
        />
      )}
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
      {enabled ? (
        <Row style={[styles.composer, { borderRadius: theme.radius(22), borderColor: theme.border, backgroundColor: theme.surface }]}>
          {client.config.pickAttachment ? (
            uploading ? <ActivityIndicator color={theme.brand} /> : <IconButton glyph="+" label={t('chat.attach')} onPress={() => void attach()} color={theme.brand} />
          ) : null}
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (v) chat.typing();
            }}
            placeholder={t('chat.placeholder')}
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={t('chat.placeholder')}
            multiline
            maxLength={5000}
            maxFontSizeMultiplier={1.8}
            style={[styles.input, { color: theme.text, fontFamily: theme.fontFamily, textAlign: dir.textAlign, writingDirection: dir.writingDirection }]}
          />
          <IconButton glyph={dir.rtl ? '◀' : '▶'} label={t('action.send')} onPress={() => void send()} color={theme.brand} />
        </Row>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { flex: 1, gap: 8 },
  messages: { gap: 10, paddingVertical: 8 },
  flex: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  item: { gap: 10 },
  divider: { gap: 8, alignItems: 'center', paddingVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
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
