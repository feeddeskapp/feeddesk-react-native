import { createContext, useContext, useSyncExternalStore } from 'react';
import type { FeedDeskClient } from '../core/client';
import type { Observable } from '../core/observable';
import type { Translate } from '../i18n/translator';
import type { Theme } from './theme';

export interface Direction {
  rtl: boolean;
  row: 'row' | 'row-reverse';
  textAlign: 'left' | 'right';
  writingDirection: 'ltr' | 'rtl';
  start: 'flex-start' | 'flex-end';
  end: 'flex-start' | 'flex-end';
}

export interface ScreenshotTarget {
  capture(): Promise<{ uri: string; width: number; height: number } | null>;
}

export interface FeedDeskUi {
  client: FeedDeskClient;
  t: Translate;
  theme: Theme;
  dir: Direction;
  screenshot: ScreenshotTarget;
}

export const FeedDeskUiContext = createContext<FeedDeskUi | null>(null);

export function useUi(): FeedDeskUi {
  const ui = useContext(FeedDeskUiContext);
  if (!ui) throw new Error('FeedDesk UI used outside <FeedDeskProvider>');
  return ui;
}

const noop = () => () => undefined;
const zero = () => 0;

export function useObservable(source: Observable | null | undefined): number {
  return useSyncExternalStore(source?.subscribe ?? noop, source?.version ?? zero, source?.version ?? zero);
}

export function direction(rtl: boolean, nativeRtl: boolean): Direction {
  const flip = rtl !== nativeRtl;
  return {
    rtl,
    row: flip ? 'row-reverse' : 'row',
    textAlign: flip ? 'right' : 'left',
    writingDirection: rtl ? 'rtl' : 'ltr',
    start: flip ? 'flex-end' : 'flex-start',
    end: flip ? 'flex-start' : 'flex-end',
  };
}
