import { CATALOG } from './generated/catalog';
import { isRtl } from './locale';

export type Messages = Readonly<Record<string, string>>;
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export function fallbackChain(code: string): string[] {
  return [code, 'en', 'tr'].filter((c, i, all) => all.indexOf(c) === i);
}

export class Translator {
  readonly rtl: boolean;
  private readonly chain: Messages[];

  constructor(
    readonly code: string,
    catalog: Readonly<Record<string, Messages>> = CATALOG,
  ) {
    this.rtl = isRtl(code);
    this.chain = fallbackChain(code)
      .map((c) => catalog[c])
      .filter((m): m is Messages => Boolean(m));
  }

  readonly t: Translate = (key, params) => {
    let template = key;
    for (const messages of this.chain) {
      const value = messages[key];
      if (typeof value === 'string' && value) {
        template = value;
        break;
      }
    }
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
  };
}
