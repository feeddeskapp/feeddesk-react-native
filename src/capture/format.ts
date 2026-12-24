const MAX = 2000;

export function truncate(s: string, max = MAX): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function describe(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'bigint') return `${value}n`;
    if (typeof value === 'function') return `[Function ${(value as { name?: string }).name || 'anonymous'}]`;
    if (typeof value === 'symbol') return value.toString();
    if (value === undefined) return 'undefined';
    return value;
  }
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (seen.has(value)) return '[Circular]';
  if (depth > 3) return Array.isArray(value) ? '[Array]' : '[Object]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => describe(v, seen, depth + 1));
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const key of Object.keys(value)) {
    if (count++ >= 50) break;
    try {
      out[key] = describe((value as Record<string, unknown>)[key], seen, depth + 1);
    } catch {
      out[key] = '[Unreadable]';
    }
  }
  return out;
}

export function describeError(error: Error): string {
  const head = `${error.name}: ${error.message}`;
  const stack = typeof error.stack === 'string' ? error.stack.trim() : '';
  if (!stack) return head;
  return error.message && stack.includes(error.message) ? stack : `${head}\n${stack}`;
}

export function stringify(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return describeError(value);
  const described = describe(value, new WeakSet(), 0);
  if (typeof described === 'string') return described;
  try {
    return JSON.stringify(described) ?? String(value);
  } catch {
    return String(value);
  }
}

export function formatArgs(args: readonly unknown[]): string {
  return truncate(args.map(stringify).join(' '));
}
