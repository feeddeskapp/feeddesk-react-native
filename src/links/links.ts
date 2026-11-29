import type { TabId } from '../types';

export type LinkType = 'chat' | 'roadmap' | 'feedback' | 'changelog' | 'board' | 'survey' | 'offer';

export interface FeedDeskLink {
  type: LinkType;
  id: string | null;
  messageId: string | null;
}

const TYPES: readonly LinkType[] = ['chat', 'roadmap', 'feedback', 'changelog', 'board', 'survey', 'offer'];
const NESTED_KEYS = ['data', 'userInfo', 'custom', 'notification', 'request', 'content'];

function asType(value: unknown): LinkType | null {
  if (typeof value !== 'string') return null;
  const lower = value.toLowerCase() as LinkType;
  return TYPES.includes(lower) ? lower : null;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function parseDeepLink(input: unknown): FeedDeskLink | null {
  if (typeof input !== 'string') return null;
  const m = input.trim().match(/^feeddesk:\/\/([a-z_]+)(?:\/([^/?#]+))?\/?(\?[^#]*)?(?:#.*)?$/i);
  if (!m) return null;
  const type = asType(m[1]);
  if (!type) return null;
  let id: string | null = null;
  if (m[2]) {
    try {
      id = decodeURIComponent(m[2]);
    } catch {
      return null;
    }
  }
  const messageId = m[3] ? /[?&]messageId=([^&]+)/.exec(m[3])?.[1] ?? null : null;
  return { type, id, messageId: messageId ? decodeURIComponent(messageId) : null };
}

function decodeObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

function findPayload(data: unknown, depth = 0): Record<string, unknown> | null {
  const obj = decodeObject(data);
  if (!obj || depth > 4) return null;
  const direct = decodeObject(obj.feeddesk);
  if (direct) return direct;
  for (const key of NESTED_KEYS) {
    const nested = findPayload(obj[key], depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function notificationPayload(data: unknown): Record<string, unknown> | null {
  return findPayload(data);
}

export function parseNotification(data: unknown): FeedDeskLink | null {
  const payload = findPayload(data);
  if (!payload) return null;
  const linked = parseDeepLink(payload.deepLink);
  const type = asType(payload.type) ?? linked?.type ?? null;
  if (!type) return null;
  return {
    type,
    id: nonEmpty(payload.id) ?? linked?.id ?? null,
    messageId: nonEmpty(payload.messageId) ?? linked?.messageId ?? null,
  };
}

export function tabForLink(link: FeedDeskLink): TabId | null {
  switch (link.type) {
    case 'chat':
      return 'chat';
    case 'roadmap':
      return 'roadmap';
    case 'changelog':
      return 'changelog';
    case 'feedback':
    case 'board':
      return 'board';
    default:
      return null;
  }
}
