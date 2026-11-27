import type { Breadcrumb, BreadcrumbType, ConsoleEntry, FeedbackLogs, LogLevel } from '../types';
import { formatArgs, truncate } from './format';
import { maskText, maskValue } from './mask';
import { RingBuffer } from './ring-buffer';

type ConsoleLike = Record<LogLevel, (...args: unknown[]) => void>;

const LEVELS: LogLevel[] = ['log', 'info', 'warn', 'error', 'debug'];

export class Telemetry {
  readonly logs = new RingBuffer<ConsoleEntry>(50);
  readonly breadcrumbs = new RingBuffer<Breadcrumb>(50);
  currentScreen: string | undefined;
  private restoreConsole: (() => void) | null = null;

  constructor(private readonly clock: () => Date = () => new Date()) {}

  private now(): string {
    return this.clock().toISOString();
  }

  log(message: string, level: LogLevel = 'info'): void {
    const safeLevel = LEVELS.includes(level) ? level : 'info';
    this.logs.push({ level: safeLevel, message: truncate(String(message)), timestamp: this.now() });
    this.breadcrumb('log', String(message), { level: safeLevel });
  }

  breadcrumb(type: BreadcrumbType, message: string, data?: Record<string, unknown>): void {
    const crumb: Breadcrumb = { type, message: truncate(String(message)), timestamp: this.now() };
    if (data && typeof data === 'object') crumb.data = data;
    this.breadcrumbs.push(crumb);
  }

  screen(name: string): void {
    const value = String(name ?? '').trim();
    if (!value || value === this.currentScreen) return;
    const from = this.currentScreen;
    this.currentScreen = value;
    this.breadcrumb('navigation', value, from ? { from } : undefined);
  }

  captureConsole(target: ConsoleLike = console as unknown as ConsoleLike): void {
    if (this.restoreConsole) return;
    const originals = new Map<LogLevel, (...args: unknown[]) => void>();
    for (const level of LEVELS) {
      const original = target[level];
      if (typeof original !== 'function') continue;
      originals.set(level, original);
      target[level] = (...args: unknown[]) => {
        try {
          this.logs.push({ level, message: formatArgs(args), timestamp: this.now() });
        } catch {
          void 0;
        }
        original.apply(target, args);
      };
    }
    this.restoreConsole = () => {
      originals.forEach((fn, level) => {
        target[level] = fn;
      });
    };
  }

  releaseConsole(): void {
    this.restoreConsole?.();
    this.restoreConsole = null;
  }

  snapshot(pii: boolean): FeedbackLogs {
    const text = (s: string) => (pii ? maskText(s) : (maskValue(s, false) as string));
    return {
      console: this.logs.toArray().map((e) => ({ ...e, message: text(e.message) })),
      network: [],
      breadcrumbs: this.breadcrumbs.toArray().map((b) => {
        const crumb: Breadcrumb = { ...b, message: text(b.message) };
        if (b.data) crumb.data = maskValue(b.data, pii) as Record<string, unknown>;
        return crumb;
      }),
    };
  }

  clear(): void {
    this.logs.clear();
    this.breadcrumbs.clear();
  }
}
