import type { AuthProvider } from '../src/api/client';
import type { ChatApi } from '../src/chat/chat-api';
import { ChatController } from '../src/chat/chat-controller';
import { MessageStore, startsConversation } from '../src/chat/message-store';
import type { SocketAuth } from '../src/chat/realtime';
import type { ChatMessage, ChatStatus } from '../src/types';

const msg = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  conversationId: 'c1',
  sender: 'team',
  kind: 'text',
  body: id,
  payload: null,
  createdAt: `2026-01-01T00:00:0${id.replace(/\D/g, '') || '0'}Z`,
  readAt: null,
  senderName: 'Ayşe',
  attachments: [],
  ...extra,
});

describe('message store', () => {
  it('merges pages, dedupes by id and keeps order', () => {
    const store = new MessageStore();
    store.applyPage({ items: [msg('m3'), msg('m4')], hasMore: true, nextBefore: 'm3' }, false);
    store.applyPage({ items: [msg('m1'), msg('m2'), msg('m3')], hasMore: false, nextBefore: null }, true);
    expect(store.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(store.hasMore).toBe(false);
    expect(store.upsert(msg('m2'))).toBe(false);
    expect(store.messages).toHaveLength(4);
  });

  it('absorbs the realtime echo of a pending message', () => {
    const store = new MessageStore();
    const pending = store.addPending('hello');
    expect(store.messages[0]!.local).toBe('sending');
    store.upsert(msg('m9', { sender: 'end_user', body: 'hello' }));
    expect(store.messages.map((m) => m.id)).toEqual(['m9']);
    store.confirm(pending.id, msg('m9', { sender: 'end_user', body: 'hello' }));
    expect(store.messages.map((m) => m.id)).toEqual(['m9']);
  });

  it('marks own messages read up to a timestamp', () => {
    const store = new MessageStore();
    store.upsert(msg('m1', { sender: 'end_user' }));
    store.upsert(msg('m5', { sender: 'end_user' }));
    expect(store.markReadUpTo('2026-01-01T00:00:02Z')).toBe(true);
    expect(store.messages.map((m) => Boolean(m.readAt))).toEqual([true, false]);
  });

  it('scopes read receipts to a conversation', () => {
    const store = new MessageStore();
    store.upsert(msg('m1', { sender: 'end_user', conversationId: 'c1' }));
    store.upsert(msg('m2', { sender: 'end_user', conversationId: 'c2' }));
    expect(store.markReadUpTo('2026-01-01T00:00:09Z', 'c2')).toBe(true);
    expect(store.messages.map((m) => Boolean(m.readAt))).toEqual([false, true]);
  });

  it('flags the first message of each new conversation', () => {
    const messages = [msg('m1'), msg('m2'), msg('m3', { conversationId: 'c2' }), msg('m4', { conversationId: 'c2' })];
    expect(messages.map((_, i) => startsConversation(messages, i))).toEqual([false, false, true, false]);
  });

  it('gives pending messages the current conversation', () => {
    const store = new MessageStore();
    expect(store.addPending('a').conversationId).toBe('');
    store.upsert(msg('m1', { conversationId: 'c3' }));
    expect(store.addPending('b').conversationId).toBe('c3');
  });
});

type Handler = (...args: never[]) => void;

class FakeSocket {
  connected = false;
  active = true;
  handlers = new Map<string, Handler>();
  emitted: Array<[string, unknown]> = [];
  auth: Partial<SocketAuth> = {};
  constructor(private readonly options: { auth: (cb: (d: SocketAuth) => void) => void }) {}
  on(event: string, handler: Handler) {
    this.handlers.set(event, handler);
  }
  emit(event: string, payload: unknown) {
    this.emitted.push([event, payload]);
  }
  connect() {
    this.options.auth((d) => {
      this.auth = d;
    });
  }
  disconnect() {
    this.connected = false;
  }
  fire(event: string, payload?: unknown) {
    if (event === 'connect') this.connected = true;
    (this.handlers.get(event) as ((p: unknown) => void) | undefined)?.(payload);
  }
}

describe('chat controller realtime', () => {
  const auth: AuthProvider = { token: async () => 't1', refresh: async () => 't2' };
  const api = (status: ChatStatus = { enabled: true, online: true }): ChatApi & { reads: number; handoffs: number; sent: unknown[]; pages: Array<[string | null, number]> } => {
    const state = { reads: 0, handoffs: 0, sent: [] as unknown[], pages: [] as Array<[string | null, number]> };
    return Object.assign(state, {
      status: async () => status,
      handoff: async () => {
        state.handoffs += 1;
        return { ok: true, handedOff: true };
      },
      messages: async (before: string | null, limit: number) => {
        state.pages.push([before, limit]);
        return before
          ? { items: [msg('m0')], hasMore: false, nextBefore: null, unread: 0 }
          : { items: [msg('m1')], hasMore: true, nextBefore: 'm1', unread: 2 };
      },
      send: async (body: { body?: string }) => {
        state.sent.push(body);
        return msg('m7', { sender: 'end_user', body: body.body ?? null });
      },
      read: async () => {
        state.reads += 1;
      },
      upload: async () => ({ id: 'a1', url: 'https://x' }),
    });
  };

  it('authenticates the socket, merges events and counts unread', async () => {
    let socket: FakeSocket | null = null;
    const chatApi = api();
    const chat = new ChatController({
      api: chatApi,
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: (_url, options) => (socket = new FakeSocket(options)),
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    await chat.loadLatest();
    expect(chat.unread()).toBe(2);
    chat.connect();
    await Promise.resolve();
    expect(socket!.auth).toEqual({ key: 'pk_1', token: 't1', features: ['ai-sender'] });
    socket!.fire('connect');
    expect(chat.connected).toBe(true);
    socket!.fire('message', { conversationId: 'c1', message: msg('m2') });
    socket!.fire('message', { conversationId: 'c1', message: msg('m2') });
    expect(chat.thread.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(chat.unread()).toBe(3);
    socket!.fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(chat.typingName()).toEqual({ name: 'Ayşe', ai: false });
    socket!.fire('message', { conversationId: 'c2', message: msg('m3', { conversationId: 'c2' }) });
    expect(chat.typingName()).toBeNull();
    expect(chat.thread.messages.map((m) => m.conversationId)).toEqual(['c1', 'c1', 'c2']);
    chat.setActive(true);
    expect(chat.unread()).toBe(0);
    chat.typing();
    chat.typing();
    expect(socket!.emitted).toEqual([['typing', {}]]);
    chat.destroy();
  });

  it('refreshes the session when the socket token expired', async () => {
    let refreshed = 0;
    let socket: FakeSocket | null = null;
    const chat = new ChatController({
      api: api(),
      auth: { token: async () => 't1', refresh: async () => `t${++refreshed + 1}` },
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: (_url, options) => (socket = new FakeSocket(options)),
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    chat.connect();
    socket!.fire('connect_error', { message: 'SDK_SESSION_EXPIRED' });
    await Promise.resolve();
    expect(refreshed).toBe(1);
    chat.destroy();
  });

  it('sends into the thread with context and pages older messages', async () => {
    const chatApi = api();
    const chat = new ChatController({
      api: chatApi,
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: null,
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    await chat.loadLatest();
    await chat.send('next', []);
    expect(chatApi.sent).toEqual([{ body: 'next', context: { sdk: { name: 'x', version: '1' } } }]);
    expect(chat.thread.messages.map((m) => m.id)).toEqual(['m1', 'm7']);
    expect(chat.thread.messages.every((m) => !m.local)).toBe(true);
    expect(await chat.loadOlder()).toBe(true);
    expect(chatApi.pages).toEqual([[null, 30], ['m1', 30]]);
    expect(chat.thread.messages.map((m) => m.id)).toEqual(['m0', 'm1', 'm7']);
    expect(await chat.loadOlder()).toBe(false);
  });

  it('marks the whole thread read once', async () => {
    jest.useFakeTimers();
    const chatApi = api();
    let forgotten = 0;
    const chat = new ChatController({
      api: chatApi,
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: null,
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => void (forgotten += 1),
    });
    await chat.loadLatest();
    chat.setActive(true);
    chat.markRead();
    jest.advanceTimersByTime(400);
    expect(chatApi.reads).toBe(1);
    expect(chat.unread()).toBe(0);
    expect(forgotten).toBe(2);
    chat.destroy();
    jest.useRealTimers();
  });

  it('refreshes the thread unread count on conversation updates', async () => {
    jest.useFakeTimers();
    let socket: FakeSocket | null = null;
    const chatApi = api();
    const chat = new ChatController({
      api: chatApi,
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: (_url, options) => (socket = new FakeSocket(options)),
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    chat.connect();
    socket!.fire('connect');
    socket!.fire('conversation', { id: 'c1', status: 'open', unread: 1 });
    socket!.fire('conversation', { id: 'c2', status: 'open', unread: 1 });
    jest.advanceTimersByTime(400);
    jest.useRealTimers();
    await new Promise((r) => setTimeout(r, 0));
    expect(chatApi.pages).toEqual([[null, 1]]);
    expect(chat.unread()).toBe(2);
    expect(chat.unreadKnown).toBe(true);
    chat.destroy();
  });

  it('shows ai typing and offers a handoff until it happens', async () => {
    let socket: FakeSocket | null = null;
    const chatApi = api({ enabled: true, online: false, ai: { enabled: true, personaName: 'Asistan' } });
    const chat = new ChatController({
      api: chatApi,
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: (_url, options) => (socket = new FakeSocket(options)),
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    await chat.loadStatus(true);
    expect(chat.aiEnabled).toBe(true);
    expect(chat.status?.ai?.personaName).toBe('Asistan');
    await chat.loadLatest();
    expect(chat.canHandoff()).toBe(false);
    chat.connect();
    socket!.fire('connect');
    socket!.fire('typing', { conversationId: 'c1', name: 'Asistan', from: 'ai' });
    expect(chat.typingName()).toEqual({ name: 'Asistan', ai: true });
    const before = chat.unread();
    socket!.fire('message', { conversationId: 'c1', message: msg('m2', { sender: 'ai', senderName: null, payload: { persona: 'Asistan' } }) });
    expect(chat.typingName()).toBeNull();
    expect(chat.unread()).toBe(before + 1);
    expect(chat.canHandoff()).toBe(true);
    expect(await chat.handoff()).toBe(true);
    expect(chatApi.handoffs).toBe(1);
    expect(chat.canHandoff()).toBe(false);
    chat.destroy();
  });

  it('hides the handoff once the handoff notice arrived', async () => {
    const chat = new ChatController({
      api: api({ enabled: true, online: true, ai: { enabled: true, personaName: null } }),
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: null,
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    await chat.loadStatus(true);
    chat.receive(msg('m1', { sender: 'ai' }));
    expect(chat.canHandoff()).toBe(true);
    chat.receive(msg('m2', { sender: 'system', kind: 'system', body: null, payload: { event: 'ai_handoff' } }));
    expect(chat.canHandoff()).toBe(false);
  });

  it('never offers a handoff when the assistant is off', async () => {
    const chat = new ChatController({
      api: api({ enabled: true, online: true }),
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: null,
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    await chat.loadStatus(true);
    chat.receive(msg('m1', { sender: 'ai' }));
    expect(chat.aiEnabled).toBe(false);
    expect(chat.canHandoff()).toBe(false);
  });
});
