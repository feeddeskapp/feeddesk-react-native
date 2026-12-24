import type { JsonStore } from '../core/storage';
import type { ConsoleEntry } from '../types';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export class CrashStore {
  constructor(
    private readonly store: JsonStore,
    private readonly key: string,
    private readonly now: () => number = Date.now,
  ) {}

  save(entry: ConsoleEntry): Promise<void> {
    return this.store.set(this.key, entry);
  }

  async load(): Promise<ConsoleEntry | null> {
    const entry = await this.store.get<ConsoleEntry>(this.key);
    if (!entry) return null;
    const age = this.now() - Date.parse(entry.timestamp);
    if (typeof entry.message === 'string' && age <= MAX_AGE_MS) return entry;
    await this.clear();
    return null;
  }

  clear(): Promise<void> {
    return this.store.set(this.key, null);
  }
}
