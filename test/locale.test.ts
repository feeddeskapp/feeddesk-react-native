import { AVAILABLE_LOCALES, CATALOG } from '../src/i18n/generated/catalog';
import { isRtl, mapLocale, resolveLocale } from '../src/i18n/locale';
import { fallbackChain, Translator } from '../src/i18n/translator';

describe('locale mapping', () => {
  it('maps aliases and Chinese scripts', () => {
    expect(mapLocale('no-NO')).toBe('nb');
    expect(mapLocale('nn')).toBe('nb');
    expect(mapLocale('iw_IL')).toBe('he');
    expect(mapLocale('zh-TW')).toBe('zh-Hant');
    expect(mapLocale('zh-HK')).toBe('zh-Hant');
    expect(mapLocale('zh-Hant-TW')).toBe('zh-Hant');
    expect(mapLocale('zh-CN')).toBe('zh-Hans');
    expect(mapLocale('zh')).toBe('zh-Hans');
    expect(mapLocale('pt-BR')).toBe('pt');
    expect(mapLocale('xx')).toBeNull();
  });

  it('resolves to en, then tr', () => {
    expect(resolveLocale(['xx-YY'], AVAILABLE_LOCALES)).toBe('en');
    expect(resolveLocale(['xx'], ['tr'])).toBe('tr');
    expect(resolveLocale(['de-AT'], AVAILABLE_LOCALES)).toBe('de');
  });

  it('flags RTL languages', () => {
    expect(['ar', 'ur', 'he'].every(isRtl)).toBe(true);
    expect(isRtl('tr')).toBe(false);
  });
});

describe('translator fallback', () => {
  it('generates every shared locale', () => {
    expect(AVAILABLE_LOCALES).toHaveLength(35);
    expect(CATALOG.tr!['survey.title']).toBeTruthy();
  });

  it('falls back per key language -> en -> tr', () => {
    expect(fallbackChain('de')).toEqual(['de', 'en', 'tr']);
    const catalog = {
      tr: { a: 'tr-a', b: 'tr-b', c: 'tr-c' },
      en: { a: 'en-a', b: 'en-b' },
      de: { a: 'de-a' },
    };
    const t = new Translator('de', catalog).t;
    expect(t('a')).toBe('de-a');
    expect(t('b')).toBe('en-b');
    expect(t('c')).toBe('tr-c');
    expect(t('missing')).toBe('missing');
  });

  it('interpolates parameters and keeps the shared survey strings reachable in every language', () => {
    for (const code of AVAILABLE_LOCALES) {
      const t = new Translator(code).t;
      expect(t('survey.reason.too_expensive')).not.toBe('survey.reason.too_expensive');
      expect(t('survey.thanks.title')).not.toBe('survey.thanks.title');
    }
    expect(new Translator('tr').t('board.votes', { count: 3 })).toBe('3 oy');
    expect(new Translator('ar').rtl).toBe(true);
  });
});
