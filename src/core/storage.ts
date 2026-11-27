export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStorage implements AsyncStorageLike {
  private readonly data = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.data.delete(key);
  }
}

export class JsonStore {
  constructor(
    private readonly storage: AsyncStorageLike,
    private readonly prefix = 'feeddesk:',
  ) {}

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.storage.getItem(this.prefix + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    try {
      if (value === null || value === undefined) await this.storage.removeItem(this.prefix + key);
      else await this.storage.setItem(this.prefix + key, JSON.stringify(value));
    } catch {
      return;
    }
  }
}
