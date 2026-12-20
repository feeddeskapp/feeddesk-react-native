import type { ApiClient } from '../api/client';
import type { FeedDeskPurchaseStore } from '../types';

export interface SubscriberLinkApi {
  link(store: FeedDeskPurchaseStore, subscriberKey: string): Promise<void>;
}

export class RestSubscriberLinkApi implements SubscriberLinkApi {
  constructor(private readonly api: ApiClient) {}

  async link(store: FeedDeskPurchaseStore, subscriberKey: string): Promise<void> {
    await this.api.request('POST', '/sdk/v1/subscriber-links', { provider: store, subscriberKey });
  }
}
