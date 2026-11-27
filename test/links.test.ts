import { parseDeepLink, parseNotification, tabForLink } from '../src/links/links';

describe('deep links', () => {
  it('parses feeddesk:// links', () => {
    expect(parseDeepLink('feeddesk://chat/abc')).toEqual({ type: 'chat', id: 'abc', messageId: null });
    expect(parseDeepLink('feeddesk://survey/3f2a?messageId=m1')).toEqual({ type: 'survey', id: '3f2a', messageId: 'm1' });
    expect(parseDeepLink('feeddesk://changelog')).toEqual({ type: 'changelog', id: null, messageId: null });
    expect(parseDeepLink('https://x.io/chat/1')).toBeNull();
    expect(parseDeepLink('feeddesk://unknown/1')).toBeNull();
  });

  it('maps links to tabs', () => {
    expect(tabForLink({ type: 'feedback', id: '1', messageId: null })).toBe('board');
    expect(tabForLink({ type: 'offer', id: '1', messageId: null })).toBe('chat');
    expect(tabForLink({ type: 'survey', id: '1', messageId: null })).toBeNull();
  });
});

describe('notification payloads', () => {
  const inner = { type: 'chat', id: 'c1', messageId: 'm1', deepLink: 'feeddesk://chat/c1' };

  it('reads APNs objects', () => {
    expect(parseNotification({ aps: { alert: 'x' }, feeddesk: inner })).toEqual({ type: 'chat', id: 'c1', messageId: 'm1' });
  });

  it('reads FCM JSON strings', () => {
    expect(parseNotification({ feeddesk: JSON.stringify(inner) })).toEqual({ type: 'chat', id: 'c1', messageId: 'm1' });
  });

  it('reads nested data from notification libraries', () => {
    expect(parseNotification({ request: { content: { data: { feeddesk: JSON.stringify({ deepLink: 'feeddesk://survey/s9', messageId: 'm2' }) } } } })).toEqual({
      type: 'survey',
      id: 's9',
      messageId: 'm2',
    });
    expect(parseNotification({ data: { feeddesk: { type: 'roadmap', id: 'r1' } } })).toEqual({ type: 'roadmap', id: 'r1', messageId: null });
  });

  it('ignores foreign payloads', () => {
    expect(parseNotification({ data: { other: 1 } })).toBeNull();
    expect(parseNotification({ feeddesk: '{bad json' })).toBeNull();
    expect(parseNotification(null)).toBeNull();
  });
});

describe('tabs from config', () => {
  it('uses features.roadmap independently of the board', () => {
    const { availableTabs } = require('../src/core/client') as typeof import('../src/core/client');
    expect(availableTabs({ features: { feedback: true, board: true, roadmap: false, chat: true } })).toEqual(['feedback', 'board', 'chat']);
    expect(availableTabs({ features: { board: false, roadmap: true, changelog: true } })).toEqual(['feedback', 'roadmap', 'changelog']);
    expect(availableTabs(null)).toEqual(['feedback']);
  });
});
