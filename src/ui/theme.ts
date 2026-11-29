import type { FeedDeskClient } from '../core/client';
import type { WidgetAppearance } from '../types';
import { parseAppearance } from './appearance';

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
  fontFamily: string | undefined;
  cornerRadius: number;
  radius(r: number): number;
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

type Palette = Omit<Theme, 'dark' | 'brand' | 'onBrand' | 'bubbleMine' | 'onBubbleMine' | 'fontFamily' | 'cornerRadius' | 'radius'>;

const DEFAULT_BRAND = '#14213D';
const DEFAULT_RADIUS = 12;

const DARK: Palette = {
  background: '#111318',
  surface: '#1B1E25',
  surfaceAlt: '#262A33',
  text: '#F3F4F6',
  textMuted: '#A1A7B3',
  border: '#343945',
  accent: '#FF8A70',
  danger: '#F87171',
  success: '#34D399',
  backdrop: 'rgba(0,0,0,0.6)',
  bubbleTheirs: '#262A33',
};

const LIGHT: Palette = {
  background: '#FFFFFF',
  surface: '#F6F7F9',
  surfaceAlt: '#ECEEF2',
  text: '#111827',
  textMuted: '#5B6472',
  border: '#DDE1E7',
  accent: '#FF6B4A',
  danger: '#DC2626',
  success: '#059669',
  backdrop: 'rgba(17,24,39,0.45)',
  bubbleTheirs: '#ECEEF2',
};

export function mixColor(from: string, to: string, amount: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a || !b) return from;
  const channel = (i: number) => Math.round(a[i]! + (b[i]! - a[i]!) * amount).toString(16).padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`.toUpperCase();
}

export function buildTheme(dark: boolean, brandColor: string, appearance?: WidgetAppearance | null, brandIsLocal = false): Theme {
  const palette = (dark ? appearance?.colors.dark : appearance?.colors.light) ?? {};
  const fromPalette = !brandIsLocal && palette.primary !== undefined;
  const brandBase = normalizeColor(fromPalette ? palette.primary : brandColor, DEFAULT_BRAND);
  const brand = !fromPalette && dark && luminance(parseHex(brandBase)!) < 0.08 ? '#8FA3D6' : brandBase;
  const onBrand = !brandIsLocal && palette.onPrimary ? palette.onPrimary : contrastText(brand);
  const base = dark ? DARK : LIGHT;
  const text = palette.text ?? base.text;
  const surfaceAlt = palette.surface ? mixColor(palette.surface, text, 0.06) : base.surfaceAlt;
  const cornerRadius = appearance?.cornerRadius ?? DEFAULT_RADIUS;
  return {
    dark,
    ...base,
    background: palette.background ?? base.background,
    surface: palette.surface ?? base.surface,
    surfaceAlt,
    text,
    textMuted: palette.mutedText ?? base.textMuted,
    border: palette.border ?? base.border,
    accent: palette.accent ?? base.accent,
    bubbleTheirs: palette.surface ? surfaceAlt : base.bubbleTheirs,
    brand,
    onBrand,
    bubbleMine: brand,
    onBubbleMine: onBrand,
    fontFamily: appearance?.fontFamily ?? undefined,
    cornerRadius,
    radius: (r: number) => Math.round((r * cornerRadius) / DEFAULT_RADIUS),
  };
}

export function clientTheme(dark: boolean, client: Pick<FeedDeskClient, 'brandColor' | 'config' | 'remoteConfig'> | null | undefined): Theme {
  const appearance = parseAppearance(client?.remoteConfig?.widget?.appearance);
  return buildTheme(dark, client?.brandColor ?? DEFAULT_BRAND, appearance, Boolean(client?.config.brandColor));
}
