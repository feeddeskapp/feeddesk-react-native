import type { Transport, TransportRequest } from '../src/api/transport';
import { CrashStore } from '../src/capture/crash-store';
import type { ErrorRuntime, GlobalErrorHandler, RejectionTrackerOptions } from '../src/capture/error-hooks';
import { stringify } from '../src/capture/format';
import { REDACTED } from '../src/capture/mask';
import { FeedDeskClient } from '../src/core/client';
import type { FeedDeskConfig } from '../src/core/config';
import { JsonStore, MemoryStorage } from '../src/core/storage';

class FakeTransport implements Transport {
  requests: TransportRequest[] = [];
  async send(req: TransportRequest) {
    this.requests.push(req);
    if (req.url.endsWith('/sdk/v1/identify')) {
      return { status: 200, text: JSON.stringify({ endUserId: 'eu1', token: 't', expiresAt: new Date(Date.now() + 86_400_000).toISOString() }) };
    }
    return { status: 201, text: JSON.stringify({ id: 'fb1', number: 1 }) };
  }
}

class FakeRuntime implements ErrorRuntime {
  calls: Array<[unknown, boolean | undefined]> = [];
  tracker: RejectionTrackerOptions | null = null;
  original: GlobalErrorHandler = (error, fatal) => {
    this.calls.push([error, fatal]);
    console.error(error);
  };
  handler: GlobalErrorHandler = this.original;
  errorUtils = {
    getGlobalHandler: () => this.handler,
    setGlobalHandler: (handler: GlobalErrorHandler) => {
      this.handler = handler;
    },
  };
  trackRejections = (options: RejectionTrackerOptions) => {
    this.tracker = options;
  };
  constructor(readonly dev = false) {}
}

const clients: FeedDeskClient[] = [];
const tick = () => new Promise((r) => setTimeout(r, 5));

function setup(config: Partial<FeedDeskConfig> = {}, runtime = new FakeRuntime()) {
  const transport = new FakeTransport();
  const client = new FeedDeskClient(
    { publishableKey: 'pk_1', transport, errorRuntime: runtime, ...config },
    { platform: { OS: 'ios', Version: '18.1' }, viewport: () => undefined, locale: () => 'en-US' },
  );
  clients.push(client);
  return { client, transport, runtime };
}

let consoleError: jest.SpyInstance;
beforeEach(() => {
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  clients.splice(0).forEach((c) => c.destroy());
  consoleError.mockRestore();
});

describe('error capture', () => {
  it('records uncaught errors with a stack by default and calls the existing handler', () => {
    const { client, runtime } = setup();
    const error = new TypeError('boom for a@b.co');
    runtime.handler(error, false);
    const logs = client.telemetry.snapshot(true);
    expect(logs.console).toHaveLength(1);
    expect(logs.console[0]!.level).toBe('error');
    expect(logs.console[0]!.message).toContain(`TypeError: boom for ${REDACTED}`);
    expect(logs.console[0]!.message).toContain('error-capture.test');
    expect(logs.breadcrumbs[0]!.message).toBe(`TypeError: boom for ${REDACTED}`);
    expect(runtime.calls).toEqual([[error, false]]);
  });

  it('does not record the same error twice when console capture is on', () => {
    const { client, runtime } = setup({ captureConsole: true });
    runtime.handler(new Error('once'), false);
    expect(client.telemetry.snapshot(true).console).toHaveLength(1);
    console.error(new Error('from console'));
    const entries = client.telemetry.snapshot(true).console;
    expect(entries).toHaveLength(2);
    expect(entries[1]!.message).toContain('error-capture.test');
  });

  it('leaves the global handler alone when captureErrors is false', () => {
    const { runtime } = setup({ captureErrors: false, captureRejections: true });
    expect(runtime.handler).toBe(runtime.original);
    expect(runtime.tracker).toBeNull();
  });

  it('restores the previous handler on destroy and keeps forwarding when wrapped by another tool', () => {
    const first = setup();
    first.client.destroy();
    expect(first.runtime.handler).toBe(first.runtime.original);

    const second = setup();
    const ours = second.runtime.handler;
    const wrapper: GlobalErrorHandler = (e, f) => ours(e, f);
    second.runtime.handler = wrapper;
    second.client.destroy();
    expect(second.runtime.handler).toBe(wrapper);
    second.runtime.handler(new Error('late'), false);
    expect(second.runtime.calls).toHaveLength(1);
    expect(second.client.telemetry.snapshot(true).console).toHaveLength(0);
  });

  it('tracks promise rejections only when enabled', () => {
    expect(setup().runtime.tracker).toBeNull();
    const { client, runtime } = setup({ captureRejections: true });
    runtime.tracker!.onUnhandled(1, new Error('rejected'));
    expect(client.telemetry.snapshot(true).console[0]!.message).toContain('Error: rejected');
    expect(runtime.calls).toHaveLength(0);
  });

  it('keeps the development warning for promise rejections', () => {
    const { client, runtime } = setup({ captureRejections: true, captureConsole: true }, new FakeRuntime(true));
    const reason = new Error('rejected');
    runtime.tracker!.onUnhandled(7, reason);
    expect((runtime.calls[0]![0] as Error).message).toContain('Uncaught (in promise, id: 7)');
    expect((runtime.calls[0]![0] as { cause?: unknown }).cause).toBe(reason);
    expect(client.telemetry.snapshot(true).console).toHaveLength(1);
  });

  it('records handled errors and non-error values', () => {
    const { client } = setup();
    client.recordError(new Error('handled'));
    client.recordError('plain text');
    const entries = client.telemetry.snapshot(true).console;
    expect(entries[0]!.message).toContain('Error: handled');
    expect(entries[1]!.message).toBe('plain text');
  });

  it('adds the message when the engine leaves it out of the stack', () => {
    const error = new Error('no message in stack');
    error.stack = 'fn@index.bundle:1:2';
    expect(stringify(error)).toBe('Error: no message in stack\nfn@index.bundle:1:2');
  });
});

describe('fatal errors', () => {
  it('saves a fatal error before the app closes and sends it with one report after restart', async () => {
    const storage = new MemoryStorage();
    const before = setup({ storage });
    before.runtime.handler(new Error('fatal one'), true);
    expect(before.runtime.calls).toHaveLength(0);
    await tick();
    expect(before.runtime.calls).toHaveLength(1);

    const after = setup({ storage });
    await tick();
    for (let i = 0; i < 60; i++) after.client.log(`line ${i}`);
    const sent = async (message: string) => {
      await after.client.feedback.submit({ type: 'bug', message });
      return JSON.parse(after.transport.requests[after.transport.requests.length - 1]!.body as string).logs.console;
    };
    const first = await sent('it closed');
    expect(first).toHaveLength(50);
    expect(first[0].message).toContain('[Previous session crash]\nError: fatal one');
    expect(first[49].message).toBe('line 59');
    const second = await sent('again');
    expect(second[0].message).toBe('line 10');

    const later = setup({ storage });
    await tick();
    expect(later.client.telemetry.previousCrash).toBeNull();
  });

  it('sends the crash with one chat message after restart', async () => {
    const storage = new MemoryStorage();
    const before = setup({ storage });
    before.runtime.handler(new Error('fatal one'), true);
    await tick();
    const after = setup({ storage });
    await tick();
    const consoleOf = async (body: string) => {
      await after.client.chat.send(body, []);
      const sent = after.transport.requests.filter((r) => r.url.endsWith('/sdk/v1/chat/messages') && r.method === 'POST');
      return JSON.parse(sent[sent.length - 1]!.body as string).logs.console as Array<{ message: string }>;
    };
    expect((await consoleOf('it closed'))[0]!.message).toContain('[Previous session crash]\nError: fatal one');
    expect(after.client.telemetry.previousCrash).toBeNull();
    expect((await consoleOf('again')).some((entry) => entry.message.includes('fatal one'))).toBe(false);
  });

  it('forwards at once without storage or in development', () => {
    const noStorage = setup();
    noStorage.runtime.handler(new Error('x'), true);
    expect(noStorage.runtime.calls).toHaveLength(1);
    const dev = setup({ storage: new MemoryStorage() }, new FakeRuntime(true));
    dev.runtime.handler(new Error('x'), true);
    expect(dev.runtime.calls).toHaveLength(1);
  });

  it('does not hold the crash back when storage hangs', () => {
    jest.useFakeTimers();
    try {
      const storage = new MemoryStorage();
      storage.setItem = () => new Promise(() => undefined);
      const { runtime } = setup({ storage });
      runtime.handler(new Error('x'), true);
      jest.advanceTimersByTime(999);
      expect(runtime.calls).toHaveLength(0);
      jest.advanceTimersByTime(1);
      expect(runtime.calls).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('forgets the crash on reset and after seven days', async () => {
    const storage = new MemoryStorage();
    const store = new JsonStore(storage);
    const { runtime } = setup({ storage });
    runtime.handler(new Error('old user'), true);
    await tick();
    const next = setup({ storage });
    await tick();
    expect(next.client.telemetry.previousCrash).not.toBeNull();
    await next.client.reset();
    expect(next.client.telemetry.previousCrash).toBeNull();

    const crashes = new CrashStore(store, 'c', () => Date.parse('2026-01-09T00:00:00Z'));
    await crashes.save({ level: 'error', message: 'old', timestamp: '2026-01-01T00:00:00Z' });
    expect(await crashes.load()).toBeNull();
    expect(await store.get('c')).toBeNull();
  });
});
