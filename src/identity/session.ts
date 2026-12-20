import type { ApiClient, AuthProvider } from '../api/client';
import { isSecretKey, REDACTED } from '../capture/mask';
import { Value } from '../core/observable';
import { hash, uuid } from '../core/ids';
import type { JsonStore } from '../core/storage';
import type { RemoteConfig, UserTraits } from '../types';

export interface IdentityEnvironment {
  locale(): string;
  timezone(): string | undefined;
  country?(): string | undefined;
  platform(): 'ios' | 'android' | 'web';
  appVersion(): Promise<string | undefined>;
}

export interface IdentifyResponse {
  endUserId: string;
  token: string;
  expiresAt: string;
  config?: RemoteConfig;
}

interface SessionRecord {
  token: string;
  expiresAt: string;
  endUserId: string;
  fingerprint: string;
}

interface StoredIdentity {
  userId: string | null;
  traits: UserTraits;
  marketingOptIn?: boolean;
}

const RESERVED = ['email', 'name', 'revenueCatAppUserId', 'adaptyProfileId'];

export function cleanTraits(traits: UserTraits): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(traits)) {
    if (RESERVED.includes(k) || v === undefined) continue;
    if (n >= 50) break;
    n++;
    out[k] = isSecretKey(k) ? REDACTED : v;
  }
  return n ? out : undefined;
}

export class Session implements AuthProvider {
  readonly config = new Value<RemoteConfig | null>(null);
  readonly endUserId = new Value<string | null>(null);
  private anonymousId: string | null = null;
  private identity: StoredIdentity = { userId: null, traits: {} };
  private record: SessionRecord | null = null;
  private loading: Promise<void> | null = null;
  private inflight: Promise<SessionRecord> | null = null;
  private inflightFingerprint = '';
  private touched = false;

  constructor(
    private readonly api: ApiClient,
    private readonly store: JsonStore,
    private readonly scope: string,
    private readonly env: IdentityEnvironment,
    private readonly clock: () => number = Date.now,
  ) {}

  get email(): string | undefined {
    const e = this.identity.traits.email;
    return typeof e === 'string' && e ? e : undefined;
  }

  get marketingOptIn(): boolean | undefined {
    return this.identity.marketingOptIn;
  }

  load(): Promise<void> {
    this.loading ??= this.doLoad();
    return this.loading;
  }

  private async doLoad(): Promise<void> {
    const [anon, identity, session, config] = await Promise.all([
      this.store.get<string>('anon'),
      this.store.get<StoredIdentity>(`identity:${this.scope}`),
      this.store.get<SessionRecord>(`session:${this.scope}`),
      this.store.get<RemoteConfig>(`config:${this.scope}`),
    ]);
    if (typeof anon === 'string' && anon) this.anonymousId = anon;
    else {
      this.anonymousId = uuid();
      void this.store.set('anon', this.anonymousId);
    }
    if (identity && !this.touched) this.identity = { userId: identity.userId ?? null, traits: identity.traits ?? {}, ...(identity.marketingOptIn !== undefined ? { marketingOptIn: identity.marketingOptIn } : {}) };
    if (session && session.token) {
      this.record = session;
      this.endUserId.value = session.endUserId;
    }
    if (config && !this.config.value) this.config.value = config;
  }

  setUser(userId: string | null, traits: UserTraits = {}): void {
    this.touched = true;
    this.identity = {
      userId: userId == null || userId === '' ? null : String(userId),
      traits: { ...traits },
      ...(this.identity.marketingOptIn !== undefined ? { marketingOptIn: this.identity.marketingOptIn } : {}),
    };
    void this.persistIdentity();
  }

  setMarketingOptIn(value: boolean): void {
    this.touched = true;
    this.identity = { ...this.identity, marketingOptIn: value };
    void this.persistIdentity();
  }

  private async persistIdentity(): Promise<void> {
    await this.load();
    await this.store.set(`identity:${this.scope}`, this.identity);
  }

  async reset(): Promise<void> {
    await this.load();
    this.touched = true;
    this.identity = { userId: null, traits: {} };
    this.record = null;
    this.endUserId.value = null;
    this.anonymousId = uuid();
    await Promise.all([
      this.store.set('anon', this.anonymousId),
      this.store.set(`session:${this.scope}`, null),
      this.store.set(`identity:${this.scope}`, null),
    ]);
  }

  async payload(): Promise<Record<string, unknown>> {
    await this.load();
    const t = this.identity.traits;
    const body: Record<string, unknown> = {
      anonymousId: this.anonymousId,
      locale: this.env.locale(),
      platform: this.env.platform(),
    };
    const tz = this.env.timezone();
    if (tz) body.timezone = tz;
    const country = this.env.country?.();
    if (country) body.country = country;
    if (this.identity.userId) body.userId = this.identity.userId;
    if (typeof t.email === 'string' && t.email) body.email = t.email;
    if (typeof t.name === 'string' && t.name) body.name = t.name;
    if (typeof t.revenueCatAppUserId === 'string' && t.revenueCatAppUserId) body.revenueCatAppUserId = t.revenueCatAppUserId;
    if (typeof t.adaptyProfileId === 'string' && t.adaptyProfileId) body.adaptyProfileId = t.adaptyProfileId;
    const traits = cleanTraits(t);
    if (traits) body.traits = traits;
    const appVersion = await this.env.appVersion().catch(() => undefined);
    if (appVersion) body.appVersion = appVersion;
    if (this.identity.marketingOptIn !== undefined) body.marketingOptIn = this.identity.marketingOptIn;
    return body;
  }

  private valid(fingerprint: string): SessionRecord | null {
    const s = this.record;
    if (!s) return null;
    const exp = Date.parse(s.expiresAt);
    if (!Number.isFinite(exp) || exp - 60_000 <= this.clock()) return null;
    return s.fingerprint === fingerprint ? s : null;
  }

  async ensure(): Promise<SessionRecord> {
    if (this.inflight) await this.inflight.catch(() => undefined);
    const body = await this.payload();
    const fingerprint = hash(JSON.stringify(body));
    return this.valid(fingerprint) ?? this.identify(body, fingerprint);
  }

  private identify(body: Record<string, unknown>, fingerprint: string): Promise<SessionRecord> {
    if (this.inflight && this.inflightFingerprint === fingerprint) return this.inflight;
    this.inflightFingerprint = fingerprint;
    const run = this.api
      .request<IdentifyResponse>('POST', '/sdk/v1/identify', body, false)
      .then((res) => {
        const record: SessionRecord = { token: res.token, expiresAt: res.expiresAt, endUserId: res.endUserId, fingerprint };
        this.record = record;
        this.endUserId.value = res.endUserId;
        void this.store.set(`session:${this.scope}`, record);
        if (res.config) this.applyConfig(res.config);
        return record;
      })
      .finally(() => {
        if (this.inflight === run) this.inflight = null;
      });
    this.inflight = run;
    return run;
  }

  applyConfig(config: RemoteConfig): void {
    this.config.value = config;
    void this.store.set(`config:${this.scope}`, config);
  }

  hasFreshSession(): boolean {
    const s = this.record;
    if (!s) return false;
    const exp = Date.parse(s.expiresAt);
    return Number.isFinite(exp) && exp - 60_000 > this.clock();
  }

  token(): Promise<string> {
    return this.ensure().then((s) => s.token);
  }

  async refresh(): Promise<string> {
    this.record = null;
    void this.store.set(`session:${this.scope}`, null);
    const body = await this.payload();
    return this.identify(body, hash(JSON.stringify(body))).then((s) => s.token);
  }
}
