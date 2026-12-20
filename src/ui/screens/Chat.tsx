import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { chatActions } from '../../chat/actions';
import { aiPersona, AI_HANDOFF_EVENT, isAiMessage } from '../../chat/ai';
import { startsConversation, type ThreadMessage } from '../../chat/message-store';
import { isAcceptedFile, MAX_ATTACHMENTS } from '../../attachments/media-picker';
import type { ChatAttachment, PickedFile } from '../../types';
import { useObservable, useUi } from '../context';
import { formatDate } from '../dates';
import { Button, IconButton, Loading, Row, Txt } from '../primitives';

function StatusLine() {
  const { client, t, theme } = useUi();
  const online = client.chat.status?.online;
  if (online === undefined) return null;
  return (
    <View style={styles.status}>
      <Row>
        <View style={[styles.dot, { backgroundColor: online ? theme.success : theme.textMuted }]} />
        <Txt variant="caption" muted style={styles.flex}>
          {t(online ? 'chat.subtitle.online' : 'chat.subtitle.offline')}
        </Txt>
      </Row>
      {client.chat.aiEnabled ? (
        <Txt variant="caption" muted>
          {t('chat.ai.notice')}
        </Txt>
      ) : null}
    </View>
  );
}

function AiBadge() {
  const { t, theme } = useUi();
  return (
    <View style={[styles.badge, { borderColor: theme.brand, borderRadius: theme.radius(6) }]}>
      <Txt variant="caption" color={theme.brand} style={styles.badgeText}>
        {t('chat.ai.badge')}
      </Txt>
    </View>
  );
}

function SenderName({ message }: { message: ThreadMessage }) {
  const { t } = useUi();
  if (!isAiMessage(message)) {
    return (
      <Txt variant="caption" muted>
        {message.senderName ?? t('chat.team')}
      </Txt>
    );
  }
  return (
    <Row style={styles.sender}>
      <Txt variant="caption" muted>
        {aiPersona(message) ?? t('chat.ai.assistant')}
      </Txt>
      <AiBadge />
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
  if (message.sender === 'system' || message.kind === 'system') {
    const p = message.payload ?? {};
    const text =
      p.event === 'converted'
        ? t(p.type === 'feature' ? 'chat.converted.feature' : 'chat.converted.bug')
        : p.event === 'closed'
          ? t('chat.closed')
          : p.event === 'reopened'
            ? t('chat.reopened')
            : p.event === AI_HANDOFF_EVENT
              ? message.body || t('chat.ai.handedOff')
              : (message.body ?? '');
    if (!text) return null;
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
      {!mine ? <SenderName message={message} /> : null}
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

type AttachSource = 'screenshot' | 'photo' | 'pdf' | 'custom';

const SOURCE_LABELS: Record<AttachSource, { glyph: string; key: string }> = {
  screenshot: { glyph: '▣', key: 'screenshot.add' },
  photo: { glyph: '▨', key: 'chat.attachPhoto' },
  pdf: { glyph: '▤', key: 'chat.attachPdf' },
  custom: { glyph: '+', key: 'chat.attach' },
};

function AttachSheet({ sources, onChoose, onClose }: { sources: AttachSource[]; onChoose(source: AttachSource): void; onClose(): void }) {
  const { t, theme } = useUi();
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('action.cancel')} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: theme.backdrop }]} />
      <View style={[styles.sheet, { backgroundColor: theme.surface, borderRadius: theme.radius(16), borderColor: theme.border }]}>
        {sources.map((source) => (
          <Pressable
            key={source}
            testID={`feeddesk.chat.attach.${source}`}
            accessibilityRole="button"
            onPress={() => onChoose(source)}
            style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Txt color={theme.brand}>{SOURCE_LABELS[source].glyph}</Txt>
            <Txt style={styles.flex}>{t(SOURCE_LABELS[source].key)}</Txt>
          </Pressable>
        ))}
        <View style={[styles.rule, { backgroundColor: theme.border }]} />
        <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.option, styles.cancel, { opacity: pressed ? 0.6 : 1 }]}>
          <Txt color={theme.brand}>{t('action.cancel')}</Txt>
        </Pressable>
      </View>
    </View>
  );
}

function PendingAttachments({ items, onRemove }: { items: ChatAttachment[]; onRemove(id: string): void }) {
  const { t, theme } = useUi();
  return (
    <Row style={styles.pendingRow}>
      {items.map((a) => (
        <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`${t('screenshot.remove')}: ${a.fileName ?? ''}`} onPress={() => onRemove(a.id)}>
          {a.mimeType.startsWith('image/') ? (
            <Image source={{ uri: a.url }} style={[styles.thumb, { borderRadius: theme.radius(8) }]} />
          ) : (
            <View style={[styles.thumb, styles.fileThumb, { borderRadius: theme.radius(8), backgroundColor: theme.surfaceAlt }]}>
              <Txt variant="caption" color={theme.brand}>
                PDF
              </Txt>
              <Txt variant="caption" muted numberOfLines={1}>
                {a.fileName ?? 'file'}
              </Txt>
            </View>
          )}
          <View style={[styles.remove, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Txt variant="caption">×</Txt>
          </View>
        </Pressable>
      ))}
    </Row>
  );
}

export function ChatThread() {
  const { client, t, theme, dir, screenshot } = useUi();
  useObservable(client.chat);
  const chat = client.chat;
  const [text, setText] = useState('');
  const [pending, setPending] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [handingOff, setHandingOff] = useState(false);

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
  const typingName = typing ? (typing.name ?? (typing.ai ? (chat.status?.ai?.personaName ?? t('chat.ai.assistant')) : null)) : null;
  const showHandoff = chat.canHandoff();
  const enabled = chat.status?.enabled !== false;

  const media = client.config.mediaPicker;
  const custom = client.config.pickAttachment;
  const sources: AttachSource[] = [
    ...(client.config.viewShot ? (['screenshot'] as const) : []),
    ...(media ? (['photo', 'pdf'] as const) : []),
    ...(custom ? (['custom'] as const) : []),
  ];
  const remaining = MAX_ATTACHMENTS - pending.length;

  const pickFrom = async (source: AttachSource): Promise<PickedFile[]> => {
    if (source === 'photo') return media ? media.pickImages(remaining) : [];
    if (source === 'pdf') {
      const file = media ? await media.pickPdf() : null;
      return file ? [file] : [];
    }
    if (source === 'custom') {
      const file = custom ? await custom() : null;
      return file ? [file] : [];
    }
    const shot = await screenshot.capture();
    return shot ? [{ uri: shot.uri, name: 'screenshot.jpg', type: 'image/jpeg' }] : [];
  };

  const attach = async (source: AttachSource) => {
    setSheetOpen(false);
    try {
      const files = await pickFrom(source);
      if (!files.length) return;
      const accepted = files.filter(isAcceptedFile).slice(0, remaining);
      setUploading(true);
      setError(accepted.length === files.length ? null : t('chat.attachmentFailed'));
      for (const file of accepted) {
        const uploaded = await chat.upload(file);
        setPending((list) => [...list, uploaded]);
      }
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

  const handoff = async () => {
    if (handingOff) return;
    setError(null);
    setHandingOff(true);
    try {
      await chat.handoff();
    } catch {
      setError(t('error.generic'));
    } finally {
      setHandingOff(false);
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
                {typingName ? t('chat.typing', { name: typingName }) : t('chat.typingTeam')}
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
      {showHandoff ? (
        <Button kind="secondary" label={t('chat.ai.talkToHuman')} onPress={() => void handoff()} loading={handingOff} style={styles.handoff} />
      ) : null}
      {pending.length ? <PendingAttachments items={pending} onRemove={(id) => setPending((list) => list.filter((x) => x.id !== id))} /> : null}
      {error ? <Txt color={theme.danger}>{error}</Txt> : null}
      {enabled ? (
        <Row style={[styles.composer, { borderRadius: theme.radius(22), borderColor: theme.border, backgroundColor: theme.surface }]}>
          {sources.length ? (
            uploading ? (
              <ActivityIndicator color={theme.brand} style={styles.attach} />
            ) : (
              <IconButton glyph="+" label={t('chat.attach')} onPress={() => remaining > 0 && setSheetOpen(true)} color={remaining > 0 ? theme.brand : theme.textMuted} />
            )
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
      {sheetOpen ? <AttachSheet sources={sources} onChoose={(source) => void attach(source)} onClose={() => setSheetOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thread: { flex: 1, gap: 8 },
  messages: { gap: 10, paddingVertical: 8 },
  flex: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { gap: 2 },
  sender: { gap: 6, alignItems: 'center' },
  badge: { borderWidth: 1, paddingHorizontal: 4 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  handoff: { alignSelf: 'center' },
  item: { gap: 10 },
  divider: { gap: 8, alignItems: 'center', paddingVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  bubble: { maxWidth: '82%', paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  attachments: { gap: 6 },
  actions: { gap: 6, maxWidth: '82%' },
  action: { alignSelf: 'stretch' },
  image: { width: 200, height: undefined, aspectRatio: 1 },
  underline: { textDecorationLine: 'underline' },
  pendingRow: { flexWrap: 'wrap', gap: 8, paddingTop: 6 },
  thumb: { width: 56, height: 56 },
  fileThumb: { alignItems: 'center', justifyContent: 'center', padding: 4 },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  attach: { width: 36, height: 40 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  cancel: { justifyContent: 'center' },
  composer: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4, alignItems: 'flex-end' },
  input: { flex: 1, minHeight: 40, maxHeight: 120, fontSize: 15, paddingVertical: 8 },
});
