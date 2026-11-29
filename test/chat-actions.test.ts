import { chatActions } from '../src/chat/actions';
import type { TabId } from '../src/types';

const ALL: TabId[] = ['feedback', 'board', 'roadmap', 'changelog', 'chat'];
const team = (actions: unknown, extra: { sender?: string; kind?: string } = {}) => ({
  sender: extra.sender ?? 'team',
  kind: extra.kind ?? 'text',
  payload: { actions },
});

describe('chatActions', () => {
  it('maps every target to its tab, feedback type and label', () => {
    const result = chatActions(team(['feedback', 'bug', 'feature', 'board', 'roadmap', 'changelog'].map((target) => ({ type: 'open', target }))), ALL);
    expect(result).toEqual([
      { target: 'feedback', tab: 'feedback', type: null, labelKey: 'tab.feedback' },
      { target: 'bug', tab: 'feedback', type: 'bug', labelKey: 'type.bug.title' },
      { target: 'feature', tab: 'feedback', type: 'feature', labelKey: 'type.feature.title' },
      { target: 'board', tab: 'board', type: null, labelKey: 'tab.board' },
      { target: 'roadmap', tab: 'roadmap', type: null, labelKey: 'tab.roadmap' },
      { target: 'changelog', tab: 'changelog', type: null, labelKey: 'tab.changelog' },
    ]);
  });

  it('ignores unknown targets, other action types, duplicates and malformed items', () => {
    const result = chatActions(team([{ type: 'open', target: 'chat' }, { type: 'link', target: 'roadmap' }, { type: 'open', target: 'roadmap' }, { type: 'open', target: 'roadmap' }, null, 'board', { target: 'toString' }]), ALL);
    expect(result.map((a) => a.target)).toEqual(['roadmap']);
  });

  it('hides actions whose tab is not visible', () => {
    const result = chatActions(team([{ type: 'open', target: 'board' }, { type: 'open', target: 'bug' }, { type: 'open', target: 'changelog' }]), ['feedback', 'chat']);
    expect(result.map((a) => a.target)).toEqual(['bug']);
  });

  it('only applies to team text messages with an actions array', () => {
    const actions = [{ type: 'open', target: 'roadmap' }];
    expect(chatActions(team(actions, { sender: 'end_user' }), ALL)).toEqual([]);
    expect(chatActions(team(actions, { kind: 'offer' }), ALL)).toEqual([]);
    expect(chatActions(team(actions, { sender: 'system', kind: 'system' }), ALL)).toEqual([]);
    expect(chatActions({ sender: 'team', kind: 'text', payload: null }, ALL)).toEqual([]);
    expect(chatActions(team({ target: 'roadmap' }), ALL)).toEqual([]);
  });
});
