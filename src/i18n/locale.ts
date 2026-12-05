export const SUPPORTED_LOCALES: readonly string[] = [
  'tr', 'en', 'es', 'pt', 'fr', 'id', 'hi', 'bn', 'ur', 'ar', 'de', 'it', 'nl', 'ca', 'sv', 'da', 'nb', 'fi',
  'pl', 'cs', 'sk', 'hu', 'ro', 'hr', 'el', 'ru', 'uk', 'ms', 'vi', 'th', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'he',
];

const RTL = ['ar', 'ur', 'he'];
const ALIASES: Record<string, string> = { no: 'nb', nn: 'nb', iw: 'he', in: 'id' };
const TRADITIONAL = ['tw', 'hk', 'mo', 'hant'];

export function mapLocale(input: string | null | undefined): string | null {
  if (!input) return null;
  const parts = input.trim().replace(/_/g, '-').toLowerCase().split('-').filter(Boolean);
  const primary = parts[0];
  if (!primary) return null;
  if (primary === 'zh') return parts.slice(1).some((p) => TRADITIONAL.includes(p)) ? 'zh-Hant' : 'zh-Hans';
  const code = ALIASES[primary] ?? primary;
  return SUPPORTED_LOCALES.includes(code) ? code : null;
}

export function resolveLocale(candidates: ReadonlyArray<string | null | undefined>, available: readonly string[]): string {
  for (const candidate of candidates) {
    const code = mapLocale(candidate);
    if (code && available.includes(code)) return code;
  }
  return available.includes('en') ? 'en' : 'tr';
}

export function isRtl(code: string): boolean {
  return RTL.includes(code);
}

export function deviceLocale(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (locale) return locale;
  } catch {
    void 0;
  }
  return 'en-US';
}

export function deviceTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export function deviceCountry(): string | undefined {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = tag.split(/[-_]/).slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));
    return region?.toUpperCase();
  } catch {
    return undefined;
  }
}
