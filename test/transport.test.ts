import { FetchTransport } from '../src/api/transport';

class FakeXhr {
  static last: FakeXhr | null = null;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  responseText = '';
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
}

describe('FetchTransport', () => {
  test('sends JSON bodies with fetch', async () => {
    const fetchFn = jest.fn().mockResolvedValue({ status: 200, text: async () => '{"ok":true}' });
    const transport = new FetchTransport(fetchFn as unknown as typeof fetch, () => new FakeXhr() as unknown as XMLHttpRequest);
    const res = await transport.send({ method: 'POST', url: 'https://api/x', headers: { a: '1' }, body: '{}' });
    expect(res).toEqual({ status: 200, text: '{"ok":true}' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test('sends multipart bodies with XMLHttpRequest so file uri parts work under Expo fetch', async () => {
    const fetchFn = jest.fn();
    const transport = new FetchTransport(fetchFn as unknown as typeof fetch, () => new FakeXhr() as unknown as XMLHttpRequest);
    const form = { parts: [] } as unknown as FormData;
    const pending = transport.send({ method: 'POST', url: 'https://api/sdk/v1/attachments', headers: { Authorization: 'Bearer t' }, body: form });
    const xhr = FakeXhr.last!;
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://api/sdk/v1/attachments');
    expect(xhr.headers).toEqual({ Authorization: 'Bearer t' });
    expect(xhr.body).toBe(form);
    xhr.status = 201;
    xhr.responseText = '{"id":"a1"}';
    xhr.onload!();
    await expect(pending).resolves.toEqual({ status: 201, text: '{"id":"a1"}' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('rejects multipart requests on network errors', async () => {
    const transport = new FetchTransport(jest.fn() as unknown as typeof fetch, () => new FakeXhr() as unknown as XMLHttpRequest);
    const pending = transport.send({ method: 'POST', url: 'u', headers: {}, body: {} as FormData });
    FakeXhr.last!.onerror!();
    await expect(pending).rejects.toThrow('Network request failed');
  });
});
