import type { Transport, TransportRequest } from '../src/api/transport';
import { FeedDeskClient } from '../src/core/client';
import { MemoryStorage } from '../src/core/storage';

class FakeTransport implements Transport {
  requests: TransportRequest[] = [];
  failLinks = false;
  async send(req: TransportRequest) {
    this.requests.push(req);
    if (req.url.endsWith('/sdk/v1/identify')) {
      return { status: 200, text: JSON.stringify({ endUserId: 'b3f1c2a4-0000-4000-8000-000000000001', token: 'tok1', expiresAt: new Date(Date.now() + 86_400_000).toISOString() }) };
    }
    if (this.failLinks) return { status: 500, text: '{}' };
    return { status: 200, text: JSON.stringify({ ok: true }) };
  }
  body(path: string): Record<string, unknown> {
    const req = this.requests.find((r) => r.url.endsWith(path));
    return JSON.parse(req!.body as string);
  }
}

function setup() {
  const transport = new FakeTransport();
  const warnings: string[] = [];
  const client = new FeedDeskClient(
    { publishableKey: 'pk_1', transport, socketFactory: null, storage: new MemoryStorage() },
    { platform: { OS: 'ios' }, viewport: () => undefined, locale: () => 'en', warn: (m) => warnings.push(m) },
  );
  return { client, transport, warnings };
}

describe('purchase links', () => {
  it('sends adaptyProfileId on identify and keeps it out of traits', async () => {
    const { client, transport } = setup();
    client.session.setUser('u1', { adaptyProfileId: 'ad_1', revenueCatAppUserId: 'rc1', plan: 'pro' });
    await client.session.ensure();
    const body = transport.body('/sdk/v1/identify');
    expect(body).toMatchObject({ userId: 'u1', adaptyProfileId: 'ad_1', revenueCatAppUserId: 'rc1', traits: { plan: 'pro' } });
    expect((body.traits as Record<string, unknown>).adaptyProfileId).toBeUndefined();
  });

  it('posts the subscriber link with the session token', async () => {
    const { client, transport } = setup();
    expect(client.purchaseAccountToken).toBeNull();
    await client.linkPurchase('app_store', ' 2000000123456789 ');
    const req = transport.requests.find((r) => r.url.endsWith('/sdk/v1/subscriber-links'))!;
    expect(req.method).toBe('POST');
    expect(req.headers.Authorization).toBe('Bearer tok1');
    expect(req.headers['X-FeedDesk-Key']).toBe('pk_1');
    expect(JSON.parse(req.body as string)).toEqual({ provider: 'app_store', subscriberKey: '2000000123456789' });
    expect(client.purchaseAccountToken).toBe('b3f1c2a4-0000-4000-8000-000000000001');
  });

  it('does not throw on network failure or an invalid id', async () => {
    const { client, transport, warnings } = setup();
    transport.failLinks = true;
    await expect(client.linkPurchase('play_store', 'token-1')).resolves.toBeUndefined();
    await expect(client.linkPurchase('adapty', '')).resolves.toBeUndefined();
    expect(transport.requests.filter((r) => r.url.endsWith('/sdk/v1/subscriber-links'))).toHaveLength(1);
    expect(warnings.some((w) => w.includes('purchase link failed'))).toBe(true);
  });
});
