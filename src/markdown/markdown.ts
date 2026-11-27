export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; url: string; children: InlineNode[] };

export type BlockNode =
  | { type: 'heading'; level: number; children: InlineNode[] }
  | { type: 'paragraph'; lines: InlineNode[][] }
  | { type: 'quote'; lines: InlineNode[][] }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'code'; text: string }
  | { type: 'rule' };

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

export function safeUrl(url: string): string | null {
  const trimmed = url.trim();
  return SAFE_URL.test(trimmed) && !/[\s<>"'`]/.test(trimmed) ? trimmed : null;
}

type Rule = { re: RegExp; build: (m: RegExpExecArray) => InlineNode | null };

const RULES: Rule[] = [
  { re: /`([^`\n]+)`/, build: (m) => ({ type: 'code', text: m[1]! }) },
  {
    re: /\[([^\]\n]+)\]\(([^)\s]+)\)/,
    build: (m) => {
      const url = safeUrl(m[2]!);
      return url ? { type: 'link', url, children: parseInline(m[1]!) } : { type: 'text', text: m[0] };
    },
  },
  { re: /\*\*(?=\S)([\s\S]*?\S)\*\*/, build: (m) => ({ type: 'strong', children: parseInline(m[1]!) }) },
  { re: /(?<![\w])__(?=\S)([\s\S]*?\S)__(?!\w)/, build: (m) => ({ type: 'strong', children: parseInline(m[1]!) }) },
  { re: /~~(?=\S)([\s\S]*?\S)~~/, build: (m) => ({ type: 'del', children: parseInline(m[1]!) }) },
  { re: /\*(?=\S)([^*]*?\S)\*/, build: (m) => ({ type: 'em', children: parseInline(m[1]!) }) },
  { re: /(?<![\w])_(?=\S)([^_]*?\S)_(?!\w)/, build: (m) => ({ type: 'em', children: parseInline(m[1]!) }) },
];

export function parseInline(text: string): InlineNode[] {
  const out: InlineNode[] = [];
  let rest = text;
  while (rest) {
    let best: { index: number; m: RegExpExecArray; rule: Rule } | null = null;
    for (const rule of RULES) {
      const m = rule.re.exec(rest);
      if (m && (!best || m.index < best.index)) best = { index: m.index, m, rule };
    }
    if (!best) {
      out.push({ type: 'text', text: rest });
      break;
    }
    if (best.index > 0) out.push({ type: 'text', text: rest.slice(0, best.index) });
    const node = best.rule.build(best.m);
    if (node) out.push(node);
    rest = rest.slice(best.index + best.m[0].length);
  }
  return mergeText(out);
}

function mergeText(nodes: InlineNode[]): InlineNode[] {
  const out: InlineNode[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === 'text' && last?.type === 'text') last.text += n.text;
    else out.push(n);
  }
  return out;
}

export function parseMarkdown(source: string): BlockNode[] {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let para: string[] | null = null;
  let quote: string[] | null = null;
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (para) blocks.push({ type: 'paragraph', lines: para.map(parseInline) });
    if (quote) blocks.push({ type: 'quote', lines: quote.map(parseInline) });
    if (list) blocks.push({ type: 'list', ordered: list.ordered, items: list.items.map(parseInline) });
    para = quote = null;
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i]!.trim().startsWith(fence[1]!)) code.push(lines[i]!);
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', level: heading[1]!.length, children: parseInline(heading[2]!) });
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ type: 'rule' });
      continue;
    }
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    const ordered = line.match(/^\s*\d{1,9}[.)]\s+(.*)$/);
    const item = bullet ?? ordered;
    if (item) {
      const isOrdered = !bullet;
      const current = list as { ordered: boolean; items: string[] } | null;
      if (!current || current.ordered !== isOrdered) {
        flush();
        list = { ordered: isOrdered, items: [] };
      }
      list!.items.push(item[1]!);
      continue;
    }
    const q = line.match(/^\s*>\s?(.*)$/);
    if (q) {
      if (!quote) {
        flush();
        quote = [];
      }
      quote.push(q[1]!);
      continue;
    }
    const currentList = list as { ordered: boolean; items: string[] } | null;
    if (currentList && /^\s{2,}\S/.test(line)) {
      currentList.items[currentList.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (!para) {
      flush();
      para = [];
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}
