import type { AuthProvider } from '../src/api/client';
import type { ChatApi } from '../src/chat/chat-api';
import { ChatController } from '../src/chat/chat-controller';
import { ConversationList, MessageStore } from '../src/chat/message-store';
import type { ChatMessage } from '../src/types';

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
    const store = new MessageStore('c1');
    store.applyPage({ items: [msg('m3'), msg('m4')], hasMore: true, nextBefore: 'm3' }, false);
    store.applyPage({ items: [msg('m1'), msg('m2'), msg('m3')], hasMore: false, nextBefore: null }, true);
    expect(store.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(store.hasMore).toBe(false);
    expect(store.upsert(msg('m2'))).toBe(false);
    expect(store.messages).toHaveLength(4);
  });

  it('absorbs the realtime echo of a pending message', () => {
    const store = new MessageStore('c1');
    const pending = store.addPending('hello');
    expect(store.messages[0]!.local).toBe('sending');
    store.upsert(msg('m9', { sender: 'end_user', body: 'hello' }));
    expect(store.messages.map((m) => m.id)).toEqual(['m9']);
    store.confirm(pending.id, msg('m9', { sender: 'end_user', body: 'hello' }));
    expect(store.messages.map((m) => m.id)).toEqual(['m9']);
  });

  it('marks own messages read up to a timestamp', () => {
    const store = new MessageStore('c1');
    store.upsert(msg('m1', { sender: 'end_user' }));
    store.upsert(msg('m5', { sender: 'end_user' }));
    expect(store.markReadUpTo('2026-01-01T00:00:02Z')).toBe(true);
    expect(store.messages.map((m) => Boolean(m.readAt))).toEqual([true, false]);
  });

  it('dedupes and sorts conversations', () => {
    const list = new ConversationList();
    list.replace([
      { id: 'a', status: 'open', subject: null, unread: 1, lastMessageAt: '2026-01-01T00:00:00Z' },
      { id: 'a', status: 'open', subject: null, unread: 1 },
      { id: 'b', status: 'open', subject: null, unread: 2, lastMessageAt: '2026-01-02T00:00:00Z' },
    ]);
    expect(list.items.map((c) => c.id)).toEqual(['b', 'a']);
    expect(list.totalUnread()).toBe(3);
  });
});

type Handler = (...args: never[]) => void;

class FakeSocket {
  connected = false;
  active = true;
  handlers = new Map<string, Handler>();
  emitted: Array<[string, unknown]> = [];
  auth: Record<string, string> = {};
  constructor(private readonly options: { auth: (cb: (d: Record<string, string>) => void) => void }) {}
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
  const api = (): ChatApi & { reads: string[] } => {
    const reads: string[] = [];
    return {
      reads,
      status: async () => ({ enabled: true, online: true }),
      conversations: async () => [{ id: 'c1', status: 'open', subject: null, unread: 0 }],
      messages: async () => ({ items: [msg('m1')], hasMore: false, nextBefore: null }),
      start: async () => ({ conversation: { id: 'c2', status: 'open', subject: null, unread: 0 }, message: msg('m1', { conversationId: 'c2', sender: 'end_user' }) }),
      send: async (_id, body) => msg('m7', { sender: 'end_user', body: body.body ?? null }),
      read: async (id) => void reads.push(id),
      upload: async () => ({ id: 'a1', url: 'https://x' }),
    };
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
    await chat.refreshConversations();
    chat.connect();
    await Promise.resolve();
    expect(socket!.auth).toEqual({ key: 'pk_1', token: 't1' });
    socket!.fire('connect');
    expect(chat.connected).toBe(true);
    socket!.fire('message', { conversationId: 'c1', message: msg('m2') });
    socket!.fire('message', { conversationId: 'c1', message: msg('m2') });
    expect(chat.thread('c1').messages.map((m) => m.id)).toEqual(['m2']);
    expect(chat.unread()).toBe(1);
    socket!.fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(chat.typingName('c1')).toEqual({ name: 'Ayşe' });
    socket!.fire('message', { conversationId: 'c1', message: msg('m3') });
    expect(chat.typingName('c1')).toBeNull();
    chat.setActive('c1');
    expect(chat.unread()).toBe(0);
    chat.typing('c1');
    chat.typing('c1');
    expect(socket!.emitted).toEqual([['typing', { conversationId: 'c1' }]]);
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

  it('starts a conversation and confirms sent messages', async () => {
    const chat = new ChatController({
      api: api(),
      auth,
      socketUrl: 'http://api/sdk',
      key: 'pk_1',
      socketFactory: null,
      context: async () => ({ sdk: { name: 'x', version: '1' } }),
      onRead: () => undefined,
    });
    const id = await chat.startConversation('hi', []);
    expect(id).toBe('c2');
    await chat.send('c2', 'next', []);
    expect(chat.thread('c2').messages.map((m) => m.id)).toEqual(['m1', 'm7']);
    expect(chat.thread('c2').messages.every((m) => !m.local)).toBe(true);
  });
});
