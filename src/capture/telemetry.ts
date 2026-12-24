import type { Breadcrumb, BreadcrumbType, ConsoleEntry, FeedbackLogs, LogLevel } from '../types';
import { formatArgs, stringify, truncate } from './format';
import { maskText, maskValue } from './mask';
import { RingBuffer } from './ring-buffer';

type ConsoleLike = Record<LogLevel, (...args: unknown[]) => void>;

const LEVELS: LogLevel[] = ['log', 'info', 'warn', 'error', 'debug'];
const CAPACITY = 50;
const CRASH_PREFIX = '[Previous session crash]';

export class Telemetry {
  readonly logs = new RingBuffer<ConsoleEntry>(CAPACITY);
  readonly breadcrumbs = new RingBuffer<Breadcrumb>(CAPACITY);
  currentScreen: string | undefined;
  previousCrash: ConsoleEntry | null = null;
  private restoreConsole: (() => void) | null = null;
  private consolePaused = false;

  constructor(private readonly clock: () => Date = () => new Date()) {}

  private now(): string {
    return this.clock().toISOString();
  }

  log(message: string, level: LogLevel = 'info'): void {
    const safeLevel = LEVELS.includes(level) ? level : 'info';
    this.logs.push({ level: safeLevel, message: truncate(String(message)), timestamp: this.now() });
    this.breadcrumb('log', String(message), { level: safeLevel });
  }

  recordError(error: unknown, fatal = false): ConsoleEntry {
    const entry: ConsoleEntry = { level: 'error', message: truncate(stringify(error)), timestamp: this.now() };
    this.logs.push(entry);
    const summary = error instanceof Error ? `${error.name}: ${error.message}` : entry.message;
    this.breadcrumb('log', summary, { level: 'error', ...(fatal ? { fatal } : {}) });
    return entry;
  }

  withoutConsoleCapture(fn: () => void): void {
    const paused = this.consolePaused;
    this.consolePaused = true;
    try {
      fn();
    } finally {
      this.consolePaused = paused;
    }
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
          if (!this.consolePaused) this.logs.push({ level, message: formatArgs(args), timestamp: this.now() });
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
    const crash = this.previousCrash;
    const entries = crash
      ? [{ ...crash, message: truncate(`${CRASH_PREFIX}\n${crash.message}`) }, ...this.logs.toArray().slice(1 - CAPACITY)]
      : this.logs.toArray();
    return {
      console: entries.map((e) => ({ ...e, message: text(e.message) })),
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
    this.previousCrash = null;
  }
}
