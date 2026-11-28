import type { FeedbackType, TabId } from '../types';

export interface ShowOptions {
  tab?: TabId | FeedbackType;
  type?: FeedbackType;
  tabs?: TabId[];
  exclusive?: boolean;
}

export interface TabResolution {
  tabs: TabId[];
  restricted: boolean;
  fallback: boolean;
}

export interface TabChrome {
  showTabBar: boolean;
  title: TabId;
}

export interface ShowRequest {
  tab: TabId | null;
  type: FeedbackType | null;
  restriction: TabId[] | null;
}

const FEEDBACK_TYPES: readonly string[] = ['bug', 'feature', 'general'];

function isFeedbackType(value: unknown): value is FeedbackType {
  return typeof value === 'string' && FEEDBACK_TYPES.includes(value);
}

function unique(tabs: readonly TabId[]): TabId[] {
  return tabs.filter((tab, i) => tabs.indexOf(tab) === i);
}

export function normalizeShow(tab?: TabId | FeedbackType | ShowOptions, options?: { exclusive?: boolean }): ShowRequest {
  const opts: ShowOptions = tab !== null && typeof tab === 'object' ? tab : { ...(tab ? { tab } : {}), ...(options ?? {}) };
  const type = isFeedbackType(opts.tab) ? opts.tab : (opts.type ?? null);
  const selected = opts.tab && !isFeedbackType(opts.tab) ? opts.tab : type ? 'feedback' : null;
  const restriction = opts.tabs ? unique(opts.tabs) : opts.exclusive && selected ? [selected] : null;
  return { tab: selected, type, restriction };
}

export function resolveTabRestriction(requested: readonly TabId[] | null | undefined, visible: readonly TabId[]): TabResolution {
  if (!requested) return { tabs: [...visible], restricted: false, fallback: false };
  const tabs = unique(requested).filter((tab) => visible.includes(tab));
  if (!tabs.length) return { tabs: [...visible], restricted: false, fallback: true };
  return { tabs, restricted: true, fallback: false };
}

export function tabChrome(resolution: TabResolution, selected: TabId): TabChrome {
  return { showTabBar: resolution.tabs.length > 1, title: selected };
}

export function supportTabs(visible: readonly TabId[] | null, requested?: readonly TabId[]): TabId[] {
  if (!visible) return ['feedback'];
  if (!visible.length) return ['feedback'];
  if (!requested) return [...visible];
  return unique(requested).filter((tab) => visible.includes(tab));
}
