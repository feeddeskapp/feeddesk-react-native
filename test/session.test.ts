import { ApiClient } from '../src/api/client';
import type { Transport, TransportRequest } from '../src/api/transport';
import { JsonStore, MemoryStorage } from '../src/core/storage';
import { Session } from '../src/identity/session';

class FakeTransport implements Transport {
  requests: TransportRequest[] = [];
  expireNext = false;
  identifies = 0;
  async send(req: TransportRequest) {
    this.requests.push(req);
    if (req.url.endsWith('/sdk/v1/identify')) {
      this.identifies++;
      return {
        status: 200,
        text: JSON.stringify({ endUserId: 'eu1', token: `tok${this.identifies}`, expiresAt: new Date(Date.now() + 86_400_000).toISOString(), config: { features: { retention: true } } }),
      };
    }
    if (this.expireNext) {
      this.expireNext = false;
      return { status: 401, text: JSON.stringify({ statusCode: 401, code: 'SDK_SESSION_EXPIRED', message: 'expired' }) };
    }
    return { status: 200, text: JSON.stringify({ ok: true, auth: req.headers.Authorization }) };
  }
}

function setup(storage = new MemoryStorage()) {
  const transport = new FakeTransport();
  const api = new ApiClient({ baseUrl: 'http://api/', key: 'pk_1', transport, language: () => 'tr-TR' });
  const session = new Session(api, new JsonStore(storage), 'scope', {
    locale: () => 'tr-TR',
    timezone: () => 'Europe/Istanbul',
    country: () => 'TR',
    platform: () => 'ios',
    appVersion: async () => '1.2.3',
  });
  api.setAuth(session);
  return { transport, api, session, storage };
}

describe('session', () => {
  it('identifies once for concurrent calls and sends the contract body', async () => {
    const { transport, api, session } = setup();
    session.setUser('u1', { email: 'a@b.co', name: 'Ali', plan: 'pro', password: 'x', revenueCatAppUserId: 'rc1' });
    await Promise.all([api.request('GET', '/sdk/v1/a'), api.request('GET', '/sdk/v1/b')]);
    expect(transport.identifies).toBe(1);
    const body = JSON.parse(transport.requests[0]!.body as string);
    expect(body).toMatchObject({ userId: 'u1', email: 'a@b.co', name: 'Ali', revenueCatAppUserId: 'rc1', platform: 'ios', locale: 'tr-TR', appVersion: '1.2.3', traits: { plan: 'pro', password: '[redacted]' } });
    expect(typeof body.anonymousId).toBe('string');
    expect(transport.requests[0]!.headers['X-FeedDesk-Key']).toBe('pk_1');
    expect(transport.requests[1]!.headers.Authorization).toBe('Bearer tok1');
    expect(session.config.value?.features?.retention).toBe(true);
    expect(session.endUserId.value).toBe('eu1');
  });

  it('re-identifies silently on SDK_SESSION_EXPIRED', async () => {
    const { transport, api } = setup();
    await api.request('GET', '/sdk/v1/a');
    transport.expireNext = true;
    const res = await api.request<{ auth: string }>('GET', '/sdk/v1/b');
    expect(res.auth).toBe('Bearer tok2');
    expect(transport.identifies).toBe(2);
  });

  it('re-identifies when the identity changes and keeps the anonymous id across instances', async () => {
    const storage = new MemoryStorage();
    const first = setup(storage);
    await first.session.token();
    first.session.setUser('u2');
    await first.session.token();
    expect(first.transport.identifies).toBe(2);
    const anon = JSON.parse(first.transport.requests[0]!.body as string).anonymousId;
    const second = setup(storage);
    await second.session.token();
    expect(second.transport.identifies).toBe(0);
    await second.session.reset();
    await second.session.token();
    expect(JSON.parse(second.transport.requests[0]!.body as string).anonymousId).not.toBe(anon);
  });
});
