import { Dimensions, Platform } from 'react-native';
import { io } from 'socket.io-client';
import type { SocketFactory, SocketLike } from './chat/realtime';
import { FeedDeskClient, type PushOptions } from './core/client';
import type { FeedDeskConfig } from './core/config';
import type { ShowOptions } from './core/tabs';
import { Value } from './core/observable';
import type { FeedbackType, FeedDeskPurchaseStore, LogLevel, TabId, UserTraits } from './types';

const socketFactory: SocketFactory = (url, options) => io(url, options) as unknown as SocketLike;

type Pending = (client: FeedDeskClient) => void;

class FeedDeskFacade {
  readonly current = new Value<FeedDeskClient | null>(null);
  private queue: Pending[] = [];

  get client(): FeedDeskClient | null {
    return this.current.value;
  }

  init(config: FeedDeskConfig): FeedDeskClient | null {
    if (!config || typeof config.publishableKey !== 'string' || !config.publishableKey) {
      console.warn('[FeedDesk] init: "publishableKey" is required');
      return null;
    }
    this.current.value?.destroy();
    const client = new FeedDeskClient(
      { ...config, socketFactory: config.socketFactory === undefined ? socketFactory : config.socketFactory },
      {
        platform: Platform as unknown as FeedDeskClientPlatform,
        viewport: () => {
          const { width, height } = Dimensions.get('window');
          return { width: Math.round(width), height: Math.round(height) };
        },
        warn: (message) => console.warn(message),
      },
    );
    this.current.value = client;
    const queued = this.queue.splice(0);
    queued.forEach((fn) => fn(client));
    return client;
  }

  private run(fn: Pending): void {
    const client = this.current.value;
    if (client) fn(client);
    else this.queue.push(fn);
  }

  identify(userId: string | null, traits?: UserTraits): void {
    this.run((c) => c.identify(userId, traits));
  }

  reset(): Promise<void> {
    return this.current.value?.reset() ?? Promise.resolve();
  }

  log(message: string, level?: LogLevel): void {
    this.run((c) => c.log(message, level));
  }

  recordError(error: unknown): void {
    this.run((c) => c.recordError(error));
  }

  track(event: string, data?: Record<string, unknown>): void {
    this.run((c) => c.track(event, data));
  }

  setScreen(name: string): void {
    this.run((c) => c.setScreen(name));
  }

  show(tab?: TabId | FeedbackType, options?: { exclusive?: boolean }): void;
  show(options: ShowOptions): void;
  show(tab?: TabId | FeedbackType | ShowOptions, options?: { exclusive?: boolean }): void {
    this.run((c) => (typeof tab === 'object' && tab !== null ? c.show(tab) : c.show(tab, options)));
  }

  openChat(): void {
    this.run((c) => c.openChat());
  }

  hide(): void {
    this.current.value?.hide();
  }

  setPushToken(token: string, options?: PushOptions): Promise<void> {
    const client = this.current.value;
    if (client) return client.setPushToken(token, options);
    this.queue.push((c) => void c.setPushToken(token, options));
    return Promise.resolve();
  }

  removePushToken(token?: string): Promise<void> {
    return this.current.value?.removePushToken(token) ?? Promise.resolve();
  }

  handleNotification(data: unknown): boolean {
    const client = this.current.value;
    return client ? client.handleNotification(data) : false;
  }

  handleDeepLink(url: string): boolean {
    const client = this.current.value;
    return client ? client.handleDeepLink(url) : false;
  }

  setMarketingOptIn(optIn: boolean): Promise<boolean> {
    const client = this.current.value;
    if (client) return client.setMarketingOptIn(optIn);
    this.queue.push((c) => void c.setMarketingOptIn(optIn));
    return Promise.resolve(false);
  }

  linkPurchase(store: FeedDeskPurchaseStore, id: string): Promise<void> {
    const client = this.current.value;
    if (client) return client.linkPurchase(store, id);
    this.queue.push((c) => void c.linkPurchase(store, id));
    return Promise.resolve();
  }

  get purchaseAccountToken(): string | null {
    return this.current.value?.purchaseAccountToken ?? null;
  }

  get unreadCount(): number {
    return this.current.value?.unread.value ?? 0;
  }
}

type FeedDeskClientPlatform = ConstructorParameters<typeof FeedDeskClient>[1]['platform'];

export const FeedDesk = new FeedDeskFacade();
