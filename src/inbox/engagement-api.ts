import type { ApiClient } from '../api/client';
import type { InboxItem } from '../types';

export type PushPlatform = 'ios' | 'android' | 'web';
export type PushProvider = 'apns' | 'fcm';

export interface PushRegistration {
  token: string;
  platform: PushPlatform;
  provider?: PushProvider;
  sandbox?: boolean;
}

export interface EngagementApi {
  registerPush(registration: PushRegistration, locale: string, timezone: string | undefined): Promise<void>;
  removePush(token: string): Promise<void>;
  setMarketingOptIn(optIn: boolean): Promise<boolean>;
  marketingOptIn(): Promise<boolean | null>;
  inbox(): Promise<InboxItem[]>;
  seen(ids: string[]): Promise<void>;
}

export function defaultProvider(platform: PushPlatform): PushProvider | undefined {
  return platform === 'ios' ? 'apns' : platform === 'android' ? 'fcm' : undefined;
}

export class RestEngagementApi implements EngagementApi {
  constructor(private readonly api: ApiClient) {}

  async registerPush(registration: PushRegistration, locale: string, timezone: string | undefined): Promise<void> {
    const provider = registration.provider ?? defaultProvider(registration.platform);
    await this.api.request('POST', '/sdk/v1/push-token', {
      token: registration.token,
      platform: registration.platform,
      ...(provider ? { provider } : {}),
      ...(registration.sandbox !== undefined ? { sandbox: registration.sandbox } : {}),
      locale,
      ...(timezone ? { timezone } : {}),
    });
  }

  async removePush(token: string): Promise<void> {
    await this.api.request('DELETE', '/sdk/v1/push-token', { token });
  }

  async setMarketingOptIn(optIn: boolean): Promise<boolean> {
    const res = await this.api.request<{ marketingOptIn?: boolean }>('PATCH', '/sdk/v1/preferences', { marketingOptIn: optIn });
    return typeof res?.marketingOptIn === 'boolean' ? res.marketingOptIn : optIn;
  }

  async marketingOptIn(): Promise<boolean | null> {
    const res = await this.api.request<{ marketingOptIn?: boolean | null }>('GET', '/sdk/v1/preferences');
    return typeof res?.marketingOptIn === 'boolean' ? res.marketingOptIn : null;
  }

  async inbox(): Promise<InboxItem[]> {
    const res = await this.api.request<{ items?: InboxItem[] }>('GET', '/sdk/v1/inbox');
    return res?.items ?? [];
  }

  async seen(ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 50) {
      await this.api.request('POST', '/sdk/v1/inbox/seen', { ids: ids.slice(i, i + 50) });
    }
  }
}
