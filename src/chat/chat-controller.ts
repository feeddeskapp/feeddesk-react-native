import type { AuthProvider } from '../api/client';
import { Observable } from '../core/observable';
import type { ChatAttachment, ChatMessage, ChatStatus, FeedbackContext, PickedFile } from '../types';
import type { ChatApi } from './chat-api';
import { ConversationList, MessageStore, type ThreadMessage } from './message-store';
import { RealtimeConnection, type SocketFactory } from './realtime';

export interface ChatHost {
  api: ChatApi;
  auth: AuthProvider;
  socketUrl: string;
  key: string;
  socketFactory: SocketFactory | null;
  context(): Promise<FeedbackContext>;
  onRead(conversationId: string): void;
  onIncoming?(message: ChatMessage, visible: boolean): void;
  now?(): number;
}

const TYPING_THROTTLE = 2500;
const TYPING_TIMEOUT = 5000;
const PAGE = 30;

type Payload = Record<string, unknown>;

export class ChatController extends Observable {
  readonly conversations = new ConversationList();
  readonly threads = new Map<string, MessageStore>();
  status: ChatStatus | null = null;
  connected = false;
  private readonly typingNames = new Map<string, { name: string | null; until: number }>();
  private realtime: RealtimeConnection | null = null;
  private active: string | null = null;
  private foreground = true;
  private lastTyping = new Map<string, number>();
  private readTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private statusAt = 0;
  private convTask: Promise<void> | null = null;

  constructor(private readonly host: ChatHost) {
    super();
  }

  private now(): number {
    return this.host.now?.() ?? Date.now();
  }

  notify(): void {
    this.changed();
  }

  connect(): void {
    if (this.realtime || !this.host.socketFactory) return;
    this.realtime = new RealtimeConnection(this.host.socketFactory, this.host.socketUrl, this.host.key, this.host.auth, {
      onEvent: (event, payload) => this.onSocket(event, payload),
      onConnect: (resumed) => {
        this.connected = true;
        this.changed();
        if (resumed) void this.resync();
      },
      onDisconnect: () => {
        this.connected = false;
        this.changed();
      },
    });
    this.realtime.start();
  }

  async reconnect(): Promise<void> {
    this.disconnect();
    this.connect();
  }

  disconnect(): void {
    this.realtime?.stop();
    this.realtime = null;
    this.connected = false;
  }

  setForeground(foreground: boolean): void {
    this.foreground = foreground;
    if (foreground) {
      this.realtime?.nudge();
      if (this.active) this.markRead(this.active);
    }
  }

  unread(): number {
    return this.conversations.totalUnread();
  }

  thread(conversationId: string): MessageStore {
    let store = this.threads.get(conversationId);
    if (!store) {
      store = new MessageStore(conversationId);
      this.threads.set(conversationId, store);
    }
    return store;
  }

  typingName(conversationId: string): { name: string | null } | null {
    const entry = this.typingNames.get(conversationId);
    return entry && entry.until > this.now() ? { name: entry.name } : null;
  }

  async loadStatus(force = false): Promise<ChatStatus | null> {
    if (!force && this.status && this.now() - this.statusAt < 60_000) return this.status;
    try {
      this.status = await this.host.api.status();
      this.statusAt = this.now();
      this.changed();
    } catch {
      return this.status;
    }
    return this.status;
  }

  refreshConversations(): Promise<void> {
    this.convTask ??= this.host.api
      .conversations()
      .then((items) => {
        this.conversations.replace(items);
        if (this.active) {
          const c = this.conversations.get(this.active);
          if (c) c.unread = 0;
        }
        this.changed();
      })
      .finally(() => {
        this.convTask = null;
      });
    return this.convTask;
  }

  async loadLatest(conversationId: string): Promise<void> {
    const page = await this.host.api.messages(conversationId, null, PAGE);
    this.thread(conversationId).applyPage(page, false);
    this.changed();
  }

  async loadOlder(conversationId: string): Promise<boolean> {
    const store = this.thread(conversationId);
    if (!store.hasMore || !store.nextBefore) return false;
    const page = await this.host.api.messages(conversationId, store.nextBefore, PAGE);
    store.applyPage(page, true);
    this.changed();
    return true;
  }

  async upload(file: PickedFile): Promise<ChatAttachment> {
    const res = await this.host.api.upload(file);
    return {
      id: res.id,
      kind: file.type === 'application/pdf' ? 'file' : 'image',
      mimeType: file.type,
      size: 0,
      fileName: file.name || null,
      width: res.width ?? null,
      height: res.height ?? null,
      url: res.url,
    };
  }

  async startConversation(body: string, attachments: ChatAttachment[]): Promise<string> {
    const context = await this.host.context().catch(() => undefined);
    const res = await this.host.api.start({
      message: body,
      ...(attachments.length ? { attachmentIds: attachments.map((a) => a.id) } : {}),
      ...(context ? { context } : {}),
    });
    const id = res.conversation.id;
    this.conversations.upsert({ ...res.conversation, unread: 0, lastMessageAt: res.message.createdAt, lastMessagePreview: res.message.body });
    const store = this.thread(id);
    store.upsert(res.message);
    store.loaded = true;
    this.changed();
    return id;
  }

  async send(conversationId: string, body: string, attachments: ChatAttachment[], retryOf?: ThreadMessage): Promise<void> {
    const store = this.thread(conversationId);
    const pending = retryOf ? (store.retry(retryOf.id) ?? retryOf) : store.addPending(body, attachments);
    this.changed();
    try {
      const message = await this.host.api.send(conversationId, {
        ...(pending.body ? { body: pending.body } : {}),
        ...(pending.attachments.length ? { attachmentIds: pending.attachments.map((a) => a.id) } : {}),
      });
      store.confirm(pending.id, message);
      const c = this.conversations.get(conversationId);
      if (c?.status === 'closed') c.status = 'open';
      this.conversations.touch(message, false);
    } catch (e) {
      store.fail(pending.id);
      throw e;
    } finally {
      this.changed();
    }
  }

  typing(conversationId: string): void {
    const now = this.now();
    if (now - (this.lastTyping.get(conversationId) ?? 0) < TYPING_THROTTLE) return;
    this.lastTyping.set(conversationId, now);
    this.realtime?.emit('typing', { conversationId });
  }

  setActive(conversationId: string | null): void {
    this.active = conversationId;
    if (conversationId) this.markRead(conversationId);
  }

  isVisible(conversationId: string): boolean {
    return this.active === conversationId && this.foreground;
  }

  markRead(conversationId: string): void {
    const c = this.conversations.get(conversationId);
    const last = this.thread(conversationId).lastTeamMessage();
    const hadUnread = (c?.unread ?? 0) > 0 || (last !== undefined && last.readAt === null);
    if (c && c.unread) {
      c.unread = 0;
      this.changed();
    }
    this.host.onRead(conversationId);
    if (!hadUnread || this.readTimers.has(conversationId)) return;
    this.readTimers.set(
      conversationId,
      setTimeout(() => {
        this.readTimers.delete(conversationId);
        void this.host.api.read(conversationId).catch(() => undefined);
      }, 300),
    );
  }

  receive(message: ChatMessage): void {
    const conversationId = message.conversationId;
    const known = this.conversations.get(conversationId);
    const isNew = this.thread(conversationId).upsert(message);
    const visible = this.isVisible(conversationId);
    if (isNew) this.conversations.touch(message, !visible);
    if (message.sender !== 'end_user') this.typingNames.delete(conversationId);
    this.changed();
    if (isNew && message.sender !== 'end_user') this.host.onIncoming?.(message, visible);
    if (visible && message.sender !== 'end_user') this.markRead(conversationId);
    if (!known) void this.refreshConversations().catch(() => undefined);
  }

  private onSocket(event: string, raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const payload = raw as Payload;
    switch (event) {
      case 'ready': {
        if (payload.teamOnline === true) {
          this.status = { ...(this.status ?? { enabled: true }), online: true };
          this.changed();
        } else if (payload.teamOnline === false) void this.loadStatus(true);
        return;
      }
      case 'message': {
        const message = payload.message as ChatMessage | undefined;
        const conversationId = (payload.conversationId as string | undefined) ?? message?.conversationId;
        if (!message || !conversationId) return;
        this.receive({ ...message, conversationId, attachments: message.attachments ?? [] });
        return;
      }
      case 'conversation': {
        if (typeof payload.id !== 'string') return;
        const visible = this.isVisible(payload.id);
        this.conversations.upsert({
          id: payload.id,
          ...(typeof payload.status === 'string' ? { status: payload.status } : {}),
          ...(typeof payload.unread === 'number' ? { unread: visible ? 0 : payload.unread } : {}),
        });
        this.changed();
        return;
      }
      case 'typing': {
        const id = payload.conversationId;
        if (typeof id !== 'string') return;
        this.typingNames.set(id, { name: typeof payload.name === 'string' ? payload.name : null, until: this.now() + TYPING_TIMEOUT });
        const prev = this.typingTimers.get(id);
        if (prev) clearTimeout(prev);
        this.typingTimers.set(
          id,
          setTimeout(() => {
            this.typingTimers.delete(id);
            this.changed();
          }, TYPING_TIMEOUT + 50),
        );
        this.changed();
        return;
      }
      case 'read': {
        const id = payload.conversationId;
        if (typeof id !== 'string') return;
        if (this.thread(id).markReadUpTo(String(payload.readAt ?? new Date(this.now()).toISOString()))) this.changed();
        return;
      }
    }
  }

  private async resync(): Promise<void> {
    await this.refreshConversations().catch(() => undefined);
    const ids = Array.from(this.threads.values())
      .filter((t) => t.loaded)
      .map((t) => t.conversationId);
    await Promise.all(ids.map((id) => this.loadLatest(id).catch(() => undefined)));
    if (this.active) this.markRead(this.active);
  }

  clear(): void {
    this.conversations.replace([]);
    this.conversations.loaded = false;
    this.threads.clear();
    this.typingNames.clear();
    this.active = null;
    this.changed();
  }

  destroy(): void {
    this.disconnect();
    this.readTimers.forEach((t) => clearTimeout(t));
    this.readTimers.clear();
    this.typingTimers.forEach((t) => clearTimeout(t));
    this.typingTimers.clear();
  }
}
