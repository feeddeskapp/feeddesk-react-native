export type Listener = () => void;

export class Observable {
  private listeners = new Set<Listener>();
  private revision = 0;

  readonly subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly version = (): number => this.revision;

  protected changed(): void {
    this.revision++;
    Array.from(this.listeners).forEach((l) => l());
  }
}

export class Value<T> extends Observable {
  constructor(private current: T) {
    super();
  }

  get value(): T {
    return this.current;
  }

  set value(next: T) {
    if (Object.is(next, this.current)) return;
    this.current = next;
    this.changed();
  }
}
