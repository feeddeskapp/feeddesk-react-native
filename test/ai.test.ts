import { ApiClient } from '../src/api/client';
import type { Transport, TransportRequest } from '../src/api/transport';
import { aiPersona, isAiMessage, isHandoffNotice, needsHandoff } from '../src/chat/ai';
import { RestChatApi } from '../src/chat/chat-api';
import { chatActions } from '../src/chat/actions';
import { MessageStore } from '../src/chat/message-store';
import type { ChatMessage } from '../src/types';

const msg = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  conversationId: 'c1',
  sender: 'ai',
  kind: 'text',
  body: id,
  payload: null,
  createdAt: '2026-01-01T00:00:00Z',
  readAt: null,
  senderName: null,
  attachments: [],
  ...extra,
});

const recorder = (text = '{}') => {
  const requests: TransportRequest[] = [];
  const transport: Transport = {
    send: async (req) => {
      requests.push(req);
      return { status: 200, text };
    },
  };
  return { requests, client: new ApiClient({ baseUrl: 'https://api/', key: 'pk_1', transport, language: () => 'tr' }) };
};

describe('ai sender', () => {
  it('declares the ai-sender feature on every request', async () => {
    const { requests, client } = recorder();
    await client.request('GET', '/sdk/v1/chat/status', undefined, false);
    expect(requests[0]!.headers['X-FeedDesk-Features']).toBe('ai-sender');
  });

  it('parses the ai status block and posts the handoff', async () => {
    const status = recorder('{"enabled":true,"online":false,"ai":{"enabled":true,"personaName":"Asistan"}}');
    expect((await new RestChatApi(status.client).status()).ai).toEqual({ enabled: true, personaName: 'Asistan' });
    const handoff = recorder('{"ok":true,"handedOff":true}');
    expect(await new RestChatApi(handoff.client).handoff()).toEqual({ ok: true, handedOff: true });
    expect(handoff.requests[0]!.method).toBe('POST');
    expect(handoff.requests[0]!.url).toBe('https://api/sdk/v1/chat/handoff');
  });

  it('reads the persona name and recognizes ai messages', () => {
    expect(isAiMessage(msg('m1'))).toBe(true);
    expect(isAiMessage(msg('m1', { sender: 'team' }))).toBe(false);
    expect(aiPersona(msg('m1', { payload: { persona: 'Asistan' }, senderName: 'Other' }))).toBe('Asistan');
    expect(aiPersona(msg('m1', { senderName: 'Bot' }))).toBe('Bot');
    expect(aiPersona(msg('m1'))).toBeNull();
  });

  it('treats ai messages as incoming in the store', () => {
    const store = new MessageStore();
    store.upsert(msg('m1', { sender: 'end_user' }));
    store.upsert(msg('m2', { createdAt: '2026-01-01T00:00:01Z' }));
    expect(store.lastTeamMessage()?.id).toBe('m2');
  });

  it('keeps action buttons on ai messages', () => {
    const actions = chatActions(msg('m1', { payload: { actions: [{ target: 'bug' }] } }), ['feedback', 'chat']);
    expect(actions.map((a) => a.target)).toEqual(['bug']);
  });

  it('needs a handoff only for conversations with ai replies and no handoff notice', () => {
    const notice = msg('m3', { sender: 'system', kind: 'system', payload: { event: 'ai_handoff' } });
    expect(isHandoffNotice(notice)).toBe(true);
    expect(isHandoffNotice(msg('m4', { sender: 'system', kind: 'system', payload: { event: 'closed' } }))).toBe(false);
    expect(needsHandoff([msg('m1', { sender: 'team' })], 'c1')).toBe(false);
    expect(needsHandoff([msg('m1')], 'c1')).toBe(true);
    expect(needsHandoff([msg('m1'), notice], 'c1')).toBe(false);
    expect(needsHandoff([msg('m1', { conversationId: 'c0' })], 'c1')).toBe(false);
    expect(needsHandoff([msg('m1')], null)).toBe(false);
  });
});
