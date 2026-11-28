import type { Transport } from '../src/api/transport';
import { FeedDeskClient } from '../src/core/client';
import { MemoryStorage } from '../src/core/storage';
import { normalizeShow, resolveTabRestriction, supportTabs, tabChrome } from '../src/core/tabs';
import type { RemoteConfig } from '../src/types';

const failing: Transport = { send: async () => ({ status: 500, text: '{}' }) };

function setup(config: RemoteConfig | null = { features: { board: true, roadmap: true, changelog: true, chat: true } }) {
  const warnings: string[] = [];
  const client = new FeedDeskClient(
    { publishableKey: 'pk_1', transport: failing, socketFactory: null, storage: new MemoryStorage() },
    { platform: { OS: 'ios' }, viewport: () => undefined, locale: () => 'en', warn: (m) => warnings.push(m) },
  );
  client.navigator.attach();
  if (config) client.session.applyConfig(config);
  return { client, warnings: () => warnings.filter((w) => w.includes('requested tabs')) };
}

describe('tab restriction', () => {
  it('normalizes show arguments', () => {
    expect(normalizeShow()).toEqual({ tab: null, type: null, restriction: null });
    expect(normalizeShow('roadmap')).toEqual({ tab: 'roadmap', type: null, restriction: null });
    expect(normalizeShow('roadmap', { exclusive: true })).toEqual({ tab: 'roadmap', type: null, restriction: ['roadmap'] });
    expect(normalizeShow('bug', { exclusive: true })).toEqual({ tab: 'feedback', type: 'bug', restriction: ['feedback'] });
    expect(normalizeShow({ tabs: ['chat', 'feedback', 'chat'] })).toEqual({ tab: null, type: null, restriction: ['chat', 'feedback'] });
  });

  it('intersects in requested order without duplicates', () => {
    expect(resolveTabRestriction(['chat', 'board', 'chat', 'roadmap'], ['feedback', 'board', 'chat'])).toEqual({ tabs: ['chat', 'board'], restricted: true, fallback: false });
    expect(resolveTabRestriction(null, ['feedback', 'chat'])).toEqual({ tabs: ['feedback', 'chat'], restricted: false, fallback: false });
  });

  it('falls back to all visible tabs when nothing matches', () => {
    expect(resolveTabRestriction(['chat'], ['feedback', 'board'])).toEqual({ tabs: ['feedback', 'board'], restricted: false, fallback: true });
  });

  it('hides the tab bar and keeps the title for a single restricted tab', () => {
    expect(tabChrome(resolveTabRestriction(['roadmap'], ['feedback', 'roadmap']), 'roadmap')).toEqual({ showTabBar: false, title: 'roadmap' });
    expect(tabChrome(resolveTabRestriction(null, ['feedback', 'roadmap']), 'feedback')).toEqual({ showTabBar: true, title: 'feedback' });
  });

  it('opens restricted, replaces on a new show and resets on close', () => {
    const { client } = setup();
    client.show('roadmap', { exclusive: true });
    expect(client.navigator.top).toEqual({ name: 'home', tab: 'roadmap' });
    expect(client.tabResolution.tabs).toEqual(['roadmap']);
    expect(client.chromeFor('roadmap').showTabBar).toBe(false);
    client.show({ tabs: ['chat', 'board'] });
    expect(client.navigator.top).toEqual({ name: 'home', tab: 'chat' });
    expect(client.tabResolution.tabs).toEqual(['chat', 'board']);
    client.show('board');
    expect(client.navigator.restriction).toBeNull();
    expect(client.tabResolution.tabs).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
    client.show('changelog', { exclusive: true });
    client.hide();
    expect(client.navigator.restriction).toBeNull();
    client.destroy();
  });

  it('clears the restriction for push, deep link and openChat', () => {
    const { client } = setup();
    client.show('roadmap', { exclusive: true });
    expect(client.handleNotification({ feeddesk: { type: 'chat', id: 'c1' } })).toBe(true);
    expect(client.navigator.restriction).toBeNull();
    expect(client.navigator.stack[0]).toEqual({ name: 'home', tab: 'chat' });
    client.show('roadmap', { exclusive: true });
    client.handleDeepLink('feeddesk://changelog');
    expect(client.navigator.restriction).toBeNull();
    expect(client.navigator.top).toEqual({ name: 'home', tab: 'changelog' });
    client.show('roadmap', { exclusive: true });
    client.openChat();
    expect(client.navigator.restriction).toBeNull();
    client.destroy();
  });

  it('warns on an empty intersection only once the config is known', () => {
    const known = setup({ features: { board: true, roadmap: false } });
    known.client.show('chat', { exclusive: true });
    expect(known.client.navigator.top).toEqual({ name: 'home', tab: 'feedback' });
    expect(known.client.tabResolution).toMatchObject({ fallback: true, tabs: ['feedback', 'board'] });
    expect(known.warnings()).toHaveLength(1);
    known.client.destroy();

    const unknown = setup(null);
    unknown.client.show('chat', { exclusive: true });
    expect(unknown.warnings()).toHaveLength(0);
    unknown.client.session.applyConfig({ features: { chat: true } });
    expect(unknown.client.tabResolution).toEqual({ tabs: ['chat'], restricted: true, fallback: false });
    expect(unknown.client.navigator.top).toEqual({ name: 'home', tab: 'chat' });
    unknown.client.destroy();

    const later = setup(null);
    later.client.show({ tabs: ['roadmap'] });
    later.client.session.applyConfig({ features: { chat: true } });
    expect(later.warnings()).toHaveLength(1);
    later.client.destroy();
  });
});

describe('support section rows', () => {
  it('shows only feedback while the config is unknown', () => {
    expect(supportTabs(null)).toEqual(['feedback']);
    expect(supportTabs(null, ['chat'])).toEqual(['feedback']);
  });

  it('falls back to feedback when the config hides every tab', () => {
    expect(supportTabs([])).toEqual(['feedback']);
  });

  it('filters requested tabs in order', () => {
    expect(supportTabs(['feedback', 'board', 'chat'])).toEqual(['feedback', 'board', 'chat']);
    expect(supportTabs(['feedback', 'board', 'chat'], ['chat', 'roadmap', 'feedback', 'chat'])).toEqual(['chat', 'feedback']);
  });

  it('renders nothing when no requested tab is visible', () => {
    expect(supportTabs(['feedback'], ['chat', 'board'])).toEqual([]);
  });

  it('uses the client config', () => {
    const { client } = setup({ features: { chat: true } });
    expect(client.supportTabs()).toEqual(['feedback', 'chat']);
    expect(client.supportTabs(['chat'])).toEqual(['chat']);
    client.destroy();
  });
});
