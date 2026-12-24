import type { AuthProvider } from '../api/client';
import { Observable } from '../core/observable';
import type { ChatAttachment, ChatMessage, ChatStatus, FeedbackContext, FeedbackLogs, PickedFile } from '../types';
import { needsHandoff } from './ai';
import type { ChatApi } from './chat-api';
import { MessageStore, type ThreadMessage } from './message-store';
import { RealtimeConnection, type SocketFactory } from './realtime';

export interface ChatHost {
  api: ChatApi;
  auth: AuthProvider;
  socketUrl: string;
  key: string;
  socketFactory: SocketFactory | null;
  context(): Promise<FeedbackContext>;
  logs?(): FeedbackLogs;
  onSent?(): void;
  onRead(): void;
  onIncoming?(message: ChatMessage, visible: boolean): void;
  now?(): number;
}

const TYPING_THROTTLE = 2500;
const TYPING_TIMEOUT = 5000;
const PAGE = 30;

type Payload = Record<string, unknown>;

export class ChatController extends Observable {
  readonly thread = new MessageStore();
  status: ChatStatus | null = null;
  connected = false;
  unreadCount = 0;
  unreadKnown = false;
  private typingEntry: { name: string | null; ai: boolean; until: number } | null = null;
  private readonly handedOff = new Set<string>();
  private realtime: RealtimeConnection | null = null;
  private active = false;
  private foreground = true;
  private lastTyping = 0;
  private readTimer: ReturnType<typeof setTimeout> | null = null;
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private unreadTimer: ReturnType<typeof setTimeout> | null = null;
  private statusAt = 0;
  private latestTask: Promise<void> | null = null;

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
      if (this.active) this.markRead();
    }
  }

  unread(): number {
    return this.unreadCount;
  }

  typingName(): { name: string | null; ai: boolean } | null {
    const entry = this.typingEntry;
    return entry && entry.until > this.now() ? { name: entry.name, ai: entry.ai } : null;
  }

  get aiEnabled(): boolean {
    return this.status?.ai?.enabled === true;
  }

  canHandoff(): boolean {
    if (!this.aiEnabled) return false;
    const conversationId = this.thread.currentConversationId();
    if (!conversationId || this.handedOff.has(conversationId)) return false;
    return needsHandoff(this.thread.messages, conversationId);
  }

  async handoff(): Promise<boolean> {
    const conversationId = this.thread.currentConversationId();
    const result = await this.host.api.handoff();
    if (conversationId && result.ok !== false) {
      this.handedOff.add(conversationId);
      this.changed();
    }
    return result.handedOff;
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

  loadLatest(): Promise<void> {
    this.latestTask ??= this.host.api
      .messages(null, PAGE)
      .then((page) => {
        this.thread.applyPage(page, false);
        this.applyUnread(page.unread);
        this.changed();
      })
      .finally(() => {
        this.latestTask = null;
      });
    return this.latestTask;
  }

  async loadOlder(): Promise<boolean> {
    const store = this.thread;
    if (!store.hasMore || !store.nextBefore) return false;
    const page = await this.host.api.messages(store.nextBefore, PAGE);
    store.applyPage(page, true);
    this.changed();
    return true;
  }

  async refreshUnread(): Promise<void> {
    const page = await this.host.api.messages(null, 1);
    this.applyUnread(page.unread);
    this.changed();
  }

  private applyUnread(unread: number | undefined): void {
    if (typeof unread !== 'number') return;
    this.unreadCount = this.isVisible() ? 0 : unread;
    this.unreadKnown = true;
  }

  async upload(file: PickedFile): Promise<ChatAttachment> {
    const res = await this.host.api.upload(file);
    return {
      id: res.id,
      kind: file.type === 'application/pdf' ? 'file' : 'image',
      mimeType: file.type,
      size: file.size ?? 0,
      fileName: file.name || null,
      width: res.width ?? null,
      height: res.height ?? null,
      url: res.url,
    };
  }

  async send(body: string, attachments: ChatAttachment[], retryOf?: ThreadMessage): Promise<void> {
    const store = this.thread;
    const pending = retryOf ? (store.retry(retryOf.id) ?? retryOf) : store.addPending(body, attachments);
    this.changed();
    try {
      const context = await this.host.context().catch(() => undefined);
      const logs = this.host.logs?.();
      const message = await this.host.api.send({
        ...(pending.body ? { body: pending.body } : {}),
        ...(pending.attachments.length ? { attachmentIds: pending.attachments.map((a) => a.id) } : {}),
        ...(context ? { context } : {}),
        ...(logs ? { logs } : {}),
      });
      this.host.onSent?.();
      store.confirm(pending.id, message);
    } catch (e) {
      store.fail(pending.id);
      throw e;
    } finally {
      this.changed();
    }
  }

  typing(): void {
    const now = this.now();
    if (now - this.lastTyping < TYPING_THROTTLE) return;
    this.lastTyping = now;
    this.realtime?.emit('typing', {});
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.markRead();
  }

  isVisible(): boolean {
    return this.active && this.foreground;
  }

  markRead(): void {
    const last = this.thread.lastTeamMessage();
    const hadUnread = this.unreadCount > 0 || (last !== undefined && last.readAt === null);
    if (this.unreadCount) {
      this.unreadCount = 0;
      this.changed();
    }
    this.host.onRead();
    if (!hadUnread || this.readTimer) return;
    this.readTimer = setTimeout(() => {
      this.readTimer = null;
      void this.host.api.read().catch(() => undefined);
    }, 300);
  }

  receive(message: ChatMessage): void {
    const isNew = this.thread.upsert(message);
    const visible = this.isVisible();
    const fromTeam = message.sender !== 'end_user';
    if (isNew && fromTeam && !visible) this.unreadCount += 1;
    if (fromTeam) this.typingEntry = null;
    this.changed();
    if (isNew && fromTeam) this.host.onIncoming?.(message, visible);
    if (visible && fromTeam) this.markRead();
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
        if (typeof payload.unread !== 'number' || this.isVisible()) return;
        this.scheduleUnreadRefresh();
        return;
      }
      case 'typing': {
        this.typingEntry = { name: typeof payload.name === 'string' && payload.name ? payload.name : null, ai: payload.from === 'ai', until: this.now() + TYPING_TIMEOUT };
        if (this.typingTimer) clearTimeout(this.typingTimer);
        this.typingTimer = setTimeout(() => {
          this.typingTimer = null;
          this.changed();
        }, TYPING_TIMEOUT + 50);
        this.changed();
        return;
      }
      case 'read': {
        const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : undefined;
        if (this.thread.markReadUpTo(String(payload.readAt ?? new Date(this.now()).toISOString()), conversationId)) this.changed();
        return;
      }
    }
  }

  private scheduleUnreadRefresh(): void {
    if (this.unreadTimer) return;
    this.unreadTimer = setTimeout(() => {
      this.unreadTimer = null;
      void this.refreshUnread().catch(() => undefined);
    }, 300);
  }

  private async resync(): Promise<void> {
    if (this.thread.loaded) await this.loadLatest().catch(() => undefined);
    else await this.refreshUnread().catch(() => undefined);
    if (this.active) this.markRead();
  }

  clear(): void {
    this.thread.clear();
    this.unreadCount = 0;
    this.unreadKnown = false;
    this.typingEntry = null;
    this.handedOff.clear();
    this.active = false;
    this.changed();
  }

  destroy(): void {
    this.disconnect();
    for (const timer of [this.readTimer, this.typingTimer, this.unreadTimer]) if (timer) clearTimeout(timer);
    this.readTimer = null;
    this.typingTimer = null;
    this.unreadTimer = null;
  }
}
