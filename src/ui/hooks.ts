import { useMemo } from 'react';
import { I18nManager, useColorScheme } from 'react-native';
import type { FeedDeskClient } from '../core/client';
import { FeedDesk } from '../FeedDesk';
import { direction, useObservable, type Direction } from './context';
import { clientTheme, type Theme } from './theme';
import type { Translate } from '../i18n/translator';

export function useFeedDeskClient(): FeedDeskClient | null {
  useObservable(FeedDesk.current);
  return FeedDesk.current.value;
}

export function useFeedDeskUnread(): number {
  const client = useFeedDeskClient();
  useObservable(client?.unread);
  return client?.unread.value ?? 0;
}

export function useStandaloneUi(client: FeedDeskClient | null): { t: Translate; theme: Theme; dir: Direction } | null {
  useObservable(client?.session.config);
  useObservable(client?.translator);
  const scheme = useColorScheme();
  const translator = client?.translator.value;
  const mode = client?.themeMode ?? 'auto';
  const dark = mode === 'dark' || (mode === 'auto' && scheme === 'dark');
  const remote = client?.remoteConfig;
  return useMemo(
    () => (translator ? { t: translator.t, theme: clientTheme(dark, client), dir: direction(translator.rtl, I18nManager.isRTL) } : null),
    [translator, dark, client, remote],
  );
}
