import { EMPTY_APPEARANCE, parseAppearance } from '../src/ui/appearance';
import { buildTheme, clientTheme, contrastText, type Theme } from '../src/ui/theme';
import type { RemoteConfig } from '../src/types';

function plain(theme: Theme): Omit<Theme, 'radius'> {
  const { radius: _radius, ...rest } = theme;
  return rest;
}

function client(remote: RemoteConfig | null, brandColor?: string) {
  const config = { publishableKey: 'pk_1', ...(brandColor ? { brandColor } : {}) };
  return { config, remoteConfig: remote, brandColor: brandColor ?? remote?.project?.brandColor ?? '#14213D' } as unknown as Parameters<typeof clientTheme>[1];
}

describe('parseAppearance', () => {
  it('returns the empty appearance for missing or invalid input', () => {
    expect(parseAppearance(undefined)).toEqual(EMPTY_APPEARANCE);
    expect(parseAppearance(null)).toEqual(EMPTY_APPEARANCE);
    expect(parseAppearance('x')).toEqual(EMPTY_APPEARANCE);
    expect(parseAppearance([])).toEqual(EMPTY_APPEARANCE);
  });

  it('keeps valid values and drops invalid ones', () => {
    const parsed = parseAppearance({
      fontFamily: '  Inter ',
      cornerRadius: 20,
      colors: {
        light: { primary: '#ff0000', onPrimary: 'red', accent: '#12345', background: '#FFFFFF', unknown: '#000000' },
        dark: 'nope',
      },
    });
    expect(parsed).toEqual({
      fontFamily: 'Inter',
      cornerRadius: 20,
      colors: { light: { primary: '#FF0000', background: '#FFFFFF' }, dark: {} },
    });
  });

  it('rejects out of range radius and blank fonts', () => {
    expect(parseAppearance({ cornerRadius: 29, fontFamily: '   ' })).toMatchObject({ cornerRadius: null, fontFamily: null });
    expect(parseAppearance({ cornerRadius: -1, fontFamily: 3 })).toMatchObject({ cornerRadius: null, fontFamily: null });
    expect(parseAppearance({ cornerRadius: Number.NaN })).toMatchObject({ cornerRadius: null });
    expect(parseAppearance({ cornerRadius: 0 })).toMatchObject({ cornerRadius: 0 });
    expect(parseAppearance({ cornerRadius: 7.6 })).toMatchObject({ cornerRadius: 8 });
  });
});

describe('buildTheme with appearance', () => {
  it('renders exactly as before when the appearance is empty', () => {
    for (const dark of [false, true]) {
      for (const brand of ['#14213D', '#FFCC00', '#000000']) {
        const before = buildTheme(dark, brand);
        const after = buildTheme(dark, brand, parseAppearance({ fontFamily: null, cornerRadius: null, colors: { light: {}, dark: {} } }));
        expect(plain(after)).toEqual(plain(before));
        expect(after.radius(17)).toBe(17);
        expect(after.fontFamily).toBeUndefined();
      }
    }
    expect(plain(buildTheme(false, '#14213D'))).toEqual({
      dark: false,
      background: '#FFFFFF',
      surface: '#F6F7F9',
      surfaceAlt: '#ECEEF2',
      text: '#111827',
      textMuted: '#5B6472',
      border: '#DDE1E7',
      brand: '#14213D',
      onBrand: '#FFFFFF',
      accent: '#FF6B4A',
      danger: '#DC2626',
      success: '#059669',
      backdrop: 'rgba(17,24,39,0.45)',
      bubbleMine: '#14213D',
      onBubbleMine: '#FFFFFF',
      bubbleTheirs: '#ECEEF2',
      fontFamily: undefined,
      cornerRadius: 12,
    });
    expect(buildTheme(true, '#14213D').brand).toBe('#8FA3D6');
  });

  it('scales radii by the corner radius', () => {
    expect(buildTheme(false, '#14213D', parseAppearance({ cornerRadius: 0 })).radius(16)).toBe(0);
    expect(buildTheme(false, '#14213D', parseAppearance({ cornerRadius: 24 })).radius(16)).toBe(32);
    expect(buildTheme(false, '#14213D', parseAppearance({ cornerRadius: 6 })).radius(9)).toBe(5);
  });

  it('applies the palette of the resolved mode', () => {
    const appearance = parseAppearance({
      fontFamily: 'Inter',
      colors: {
        light: { background: '#FAFAFA', surface: '#F0F0F0', text: '#222222', mutedText: '#666666', border: '#CCCCCC', accent: '#00AA00' },
        dark: { background: '#000000' },
      },
    });
    const light = buildTheme(false, '#14213D', appearance);
    expect(light).toMatchObject({ background: '#FAFAFA', surface: '#F0F0F0', text: '#222222', textMuted: '#666666', border: '#CCCCCC', accent: '#00AA00', fontFamily: 'Inter' });
    expect(light.surfaceAlt).not.toBe('#F0F0F0');
    expect(light.bubbleTheirs).toBe(light.surfaceAlt);
    const dark = buildTheme(true, '#14213D', appearance);
    expect(dark.background).toBe('#000000');
    expect(dark.surface).toBe('#1B1E25');
    expect(dark.surfaceAlt).toBe('#262A33');
  });

  it('uses palette primary and onPrimary, without dark lightening', () => {
    const appearance = parseAppearance({ colors: { light: { primary: '#FFCC00' }, dark: { primary: '#101010', onPrimary: '#FF00FF' } } });
    const light = buildTheme(false, '#14213D', appearance);
    expect(light.brand).toBe('#FFCC00');
    expect(light.onBrand).toBe(contrastText('#FFCC00'));
    expect(light.bubbleMine).toBe('#FFCC00');
    const dark = buildTheme(true, '#14213D', appearance);
    expect(dark.brand).toBe('#101010');
    expect(dark.onBrand).toBe('#FF00FF');
    expect(dark.onBubbleMine).toBe('#FF00FF');
  });

  it('keeps dark lightening when the brand did not come from the dark palette', () => {
    const appearance = parseAppearance({ colors: { light: { primary: '#000000' } } });
    expect(buildTheme(true, '#000000', appearance).brand).toBe('#8FA3D6');
  });
});

describe('clientTheme precedence', () => {
  const remote: RemoteConfig = {
    project: { brandColor: '#123456' },
    widget: { appearance: { fontFamily: null, cornerRadius: 4, colors: { light: { primary: '#AA0000', onPrimary: '#00FF00' }, dark: {} } } },
  };

  it('local brandColor wins over the palette primary', () => {
    const theme = clientTheme(false, client(remote, '#0000AA'));
    expect(theme.brand).toBe('#0000AA');
    expect(theme.onBrand).toBe(contrastText('#0000AA'));
    expect(theme.cornerRadius).toBe(4);
  });

  it('palette primary wins over the project brand color', () => {
    const theme = clientTheme(false, client(remote));
    expect(theme.brand).toBe('#AA0000');
    expect(theme.onBrand).toBe('#00FF00');
  });

  it('falls back to the project brand color when the mode has no primary', () => {
    expect(clientTheme(true, client({ ...remote, project: { brandColor: '#3366CC' } })).brand).toBe('#3366CC');
  });

  it('treats a server without appearance as empty', () => {
    const old: RemoteConfig = { project: { brandColor: '#123456' }, widget: { theme: 'auto' } };
    expect(plain(clientTheme(false, client(old)))).toEqual(plain(buildTheme(false, '#123456')));
    expect(plain(clientTheme(false, null))).toEqual(plain(buildTheme(false, '#14213D')));
  });
});
