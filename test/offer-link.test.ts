import type { Transport, TransportRequest } from '../src/api/transport';
import { FeedDeskClient } from '../src/core/client';
import { MemoryStorage } from '../src/core/storage';
import type { InboxItem, Offer } from '../src/types';

const offer: Offer = { offerId: 'o1', offeringId: 'winback', title: 'Come back', message: '50% off', impressionId: 'imp1', purchaseMode: 'paywall', packageId: null };
const { purchaseMode: _mode, packageId: _pkg, ...legacy } = offer;

class FakeTransport implements Transport {
  requests: TransportRequest[] = [];
  constructor(
    private readonly retention: boolean,
    private readonly inbox: InboxItem[] = [],
  ) {}
  async send(req: TransportRequest) {
    this.requests.push(req);
    if (req.url.endsWith('/sdk/v1/identify')) {
      return {
        status: 200,
        text: JSON.stringify({ endUserId: 'eu1', token: 'tok', expiresAt: new Date(Date.now() + 86_400_000).toISOString(), config: { features: { retention: this.retention } } }),
      };
    }
    if (req.url.endsWith('/sdk/v1/inbox')) return { status: 200, text: JSON.stringify({ items: this.inbox }) };
    return { status: 200, text: '{}' };
  }
  bodies(path: string): unknown[] {
    return this.requests.filter((r) => r.url.endsWith(path)).map((r) => JSON.parse(r.body as string));
  }
}

function setup(retention = true, inbox: InboxItem[] = []) {
  const transport = new FakeTransport(retention, inbox);
  const client = new FeedDeskClient(
    { publishableKey: 'pk_1', apiUrl: 'http://api', transport, socketFactory: null, storage: new MemoryStorage() },
    { platform: { OS: 'ios' }, viewport: () => undefined, locale: () => 'en' },
  );
  client.navigator.attach();
  return { client, transport };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

const push = { feeddesk: { type: 'offer', id: 'o1', ...legacy, messageId: 'n1', deepLink: 'feeddesk://offer/o1' } };

describe('offer links', () => {
  it('opens a standalone offer card from a push and marks it seen', async () => {
    const { client, transport } = setup();
    expect(client.handleNotification(push)).toBe(true);
    await flush();
    await flush();
    expect(client.navigator.top).toEqual({ name: 'offer', offer });
    expect(transport.bodies('/sdk/v1/inbox/seen')).toEqual([{ ids: ['n1'] }]);
    await client.offers.shown(offer);
    await client.offers.dismissed(offer);
    expect(transport.requests.filter((r) => r.url.endsWith('/sdk/v1/offers/imp1/event')).map((r) => JSON.parse(r.body as string).type)).toEqual(['shown', 'dismissed']);
    client.destroy();
  });

  it('reads the offer from an inbox item for deep links', async () => {
    const item: InboxItem = {
      id: 'i1',
      kind: 'offer',
      title: 'Come back',
      body: '50% off',
      deepLink: 'feeddesk://offer/o1',
      payload: { type: 'offer', id: 'o1', offeringId: 'winback', title: 'Come back', message: '50% off', impressionId: 'imp1' },
      createdAt: new Date().toISOString(),
    };
    const { client, transport } = setup(true, [item]);
    await client.inbox.refresh(true);
    expect(client.inbox.banner()?.id).toBe('i1');
    expect(client.handleDeepLink('feeddesk://offer/o1')).toBe(true);
    await flush();
    await flush();
    expect(client.navigator.top).toEqual({ name: 'offer', offer });
    expect(transport.bodies('/sdk/v1/inbox/seen')).toEqual([{ ids: ['i1'] }]);
    client.destroy();
  });

  it('reads direct purchase fields from a push', async () => {
    const { client } = setup();
    const direct = { feeddesk: { ...push.feeddesk, purchaseMode: 'direct', packageId: 'credit_1' } };
    expect(client.handleNotification(direct)).toBe(true);
    await flush();
    await flush();
    expect(client.navigator.top).toEqual({ name: 'offer', offer: { ...offer, purchaseMode: 'direct', packageId: 'credit_1' } });
    client.destroy();
  });

  it('does nothing without a payload', async () => {
    const { client, transport } = setup();
    expect(client.handleDeepLink('feeddesk://offer/o1')).toBe(false);
    expect(client.handleNotification({ feeddesk: { type: 'offer', id: 'o1' } })).toBe(false);
    await flush();
    expect(client.navigator.visible).toBe(false);
    expect(transport.requests).toHaveLength(0);
    client.destroy();
  });

  it('stays closed when retention is off', async () => {
    const { client } = setup(false);
    expect(client.handleNotification(push)).toBe(true);
    await flush();
    await flush();
    expect(client.navigator.visible).toBe(false);
    client.destroy();
  });
});
