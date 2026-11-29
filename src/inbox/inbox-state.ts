import { Observable } from '../core/observable';
import { parseDeepLink, type FeedDeskLink } from '../links/links';
import type { InboxItem } from '../types';
import type { EngagementApi } from './engagement-api';

export const BANNER_KINDS: readonly string[] = ['roadmap_released', 'feedback_reply', 'chat_reply', 'offer'];

export function linkOf(item: InboxItem): FeedDeskLink | null {
  const p = item.payload ?? {};
  const fromLink = parseDeepLink(item.deepLink);
  const type = typeof p.type === 'string' ? (parseDeepLink(`feeddesk://${p.type}`)?.type ?? null) : null;
  const id = typeof p.id === 'string' && p.id ? p.id : (fromLink?.id ?? null);
  const resolved = type ?? fromLink?.type ?? null;
  return resolved ? { type: resolved, id, messageId: item.id } : null;
}

export class InboxState extends Observable {
  private items: InboxItem[] = [];
  private readonly seenIds = new Set<string>();
  private lastFetch = 0;
  private inflight: Promise<void> | null = null;

  constructor(
    private readonly api: EngagementApi,
    private readonly clock: () => number = Date.now,
    private readonly minInterval = 60_000,
  ) {
    super();
  }

  refresh(force = false): Promise<void> {
    if (!force && this.lastFetch && this.clock() - this.lastFetch < this.minInterval) return Promise.resolve();
    this.inflight ??= this.fetch().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetch(): Promise<void> {
    this.lastFetch = this.clock();
    try {
      const fetched = await this.api.inbox();
      const ids = new Set<string>();
      this.items = fetched
        .filter((i) => i && typeof i.id === 'string' && !this.seenIds.has(i.id) && !ids.has(i.id) && (ids.add(i.id), true))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      this.changed();
    } catch {
      return;
    }
  }

  all(): readonly InboxItem[] {
    return this.items;
  }

  find(deepLink: string): InboxItem | undefined {
    return this.items.find((i) => i.deepLink === deepLink);
  }

  banner(): InboxItem | null {
    return this.items.find((i) => BANNER_KINDS.includes(i.kind)) ?? null;
  }

  unreadNonChat(): number {
    return this.items.filter((i) => BANNER_KINDS.includes(i.kind) && i.kind !== 'chat_reply').length;
  }

  unreadChat(): number {
    return this.items.filter((i) => i.kind === 'chat_reply').length;
  }

  async markSeen(ids: readonly string[]): Promise<void> {
    const list = Array.from(new Set(ids.filter(Boolean)));
    if (!list.length) return;
    list.forEach((id) => this.seenIds.add(id));
    const before = this.items.length;
    this.items = this.items.filter((i) => !this.seenIds.has(i.id));
    if (this.items.length !== before) this.changed();
    await this.api.seen(list).catch(() => undefined);
  }

  markLinkSeen(link: FeedDeskLink): Promise<void> {
    const ids = this.items
      .filter((i) => {
        const other = linkOf(i);
        return other !== null && other.type === link.type && other.id === link.id;
      })
      .map((i) => i.id);
    if (link.messageId) ids.push(link.messageId);
    return this.markSeen(ids);
  }

  forgetChat(conversationId: string): Promise<void> {
    const ids = this.items.filter((i) => i.kind === 'chat_reply' && linkOf(i)?.id === conversationId).map((i) => i.id);
    return this.markSeen(ids);
  }

  clear(): void {
    this.items = [];
    this.seenIds.clear();
    this.lastFetch = 0;
    this.changed();
  }
}
