import type { FeedbackType, TabId } from '../types';

export type ChatActionTarget = 'feedback' | 'bug' | 'feature' | 'board' | 'roadmap' | 'changelog';

export interface ChatAction {
  target: ChatActionTarget;
  tab: TabId;
  type: FeedbackType | null;
  labelKey: string;
}

const ACTIONS: Record<ChatActionTarget, Omit<ChatAction, 'target'>> = {
  feedback: { tab: 'feedback', type: null, labelKey: 'tab.feedback' },
  bug: { tab: 'feedback', type: 'bug', labelKey: 'type.bug.title' },
  feature: { tab: 'feedback', type: 'feature', labelKey: 'type.feature.title' },
  board: { tab: 'board', type: null, labelKey: 'tab.board' },
  roadmap: { tab: 'roadmap', type: null, labelKey: 'tab.roadmap' },
  changelog: { tab: 'changelog', type: null, labelKey: 'tab.changelog' },
};

function isTarget(value: unknown): value is ChatActionTarget {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, value);
}

export function chatActions(message: { sender: string; kind: string; payload: Record<string, unknown> | null }, visible: readonly TabId[]): ChatAction[] {
  if ((message.sender !== 'team' && message.sender !== 'ai') || message.kind !== 'text') return [];
  const raw = message.payload?.actions;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ChatActionTarget>();
  const actions: ChatAction[] = [];
  for (const item of raw) {
    const target = item && typeof item === 'object' ? (item as Record<string, unknown>).target : undefined;
    const type = item && typeof item === 'object' ? (item as Record<string, unknown>).type : undefined;
    if ((type !== undefined && type !== 'open') || !isTarget(target) || seen.has(target)) continue;
    const action = { target, ...ACTIONS[target] };
    if (!visible.includes(action.tab)) continue;
    seen.add(target);
    actions.push(action);
  }
  return actions;
}
