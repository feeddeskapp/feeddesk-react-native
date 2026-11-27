export interface Theme {
  dark: boolean;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  brand: string;
  onBrand: string;
  accent: string;
  danger: string;
  success: string;
  backdrop: string;
  bubbleMine: string;
  onBubbleMine: string;
  bubbleTheirs: string;
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const v = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!;
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastText(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#FFFFFF';
  return luminance(rgb) > 0.45 ? '#111827' : '#FFFFFF';
}

export function normalizeColor(hex: string | undefined, fallback: string): string {
  return hex && parseHex(hex) ? (hex.startsWith('#') ? hex : `#${hex}`) : fallback;
}

export function buildTheme(dark: boolean, brandColor: string): Theme {
  const brandBase = normalizeColor(brandColor, '#14213D');
  const rgb = parseHex(brandBase)!;
  const brand = dark && luminance(rgb) < 0.08 ? '#8FA3D6' : brandBase;
  const onBrand = contrastText(brand);
  return dark
    ? {
        dark,
        background: '#111318',
        surface: '#1B1E25',
        surfaceAlt: '#262A33',
        text: '#F3F4F6',
        textMuted: '#A1A7B3',
        border: '#343945',
        brand,
        onBrand,
        accent: '#FF8A70',
        danger: '#F87171',
        success: '#34D399',
        backdrop: 'rgba(0,0,0,0.6)',
        bubbleMine: brand,
        onBubbleMine: onBrand,
        bubbleTheirs: '#262A33',
      }
    : {
        dark,
        background: '#FFFFFF',
        surface: '#F6F7F9',
        surfaceAlt: '#ECEEF2',
        text: '#111827',
        textMuted: '#5B6472',
        border: '#DDE1E7',
        brand,
        onBrand,
        accent: '#FF6B4A',
        danger: '#DC2626',
        success: '#059669',
        backdrop: 'rgba(17,24,39,0.45)',
        bubbleMine: brand,
        onBubbleMine: onBrand,
        bubbleTheirs: '#ECEEF2',
      };
}
