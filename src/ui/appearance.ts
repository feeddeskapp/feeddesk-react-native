import type { AppearancePalette, WidgetAppearance } from '../types';

const PALETTE_KEYS: readonly (keyof AppearancePalette)[] = ['primary', 'onPrimary', 'accent', 'background', 'surface', 'text', 'mutedText', 'border'];
const HEX = /^#[0-9a-f]{6}$/i;
const MAX_RADIUS = 28;
const MAX_FONT_LENGTH = 100;

export const EMPTY_APPEARANCE: WidgetAppearance = Object.freeze({
  fontFamily: null,
  cornerRadius: null,
  colors: Object.freeze({ light: Object.freeze({}), dark: Object.freeze({}) }),
}) as WidgetAppearance;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePalette(raw: unknown): AppearancePalette {
  if (!isRecord(raw)) return {};
  const palette: AppearancePalette = {};
  for (const key of PALETTE_KEYS) {
    const value = raw[key];
    if (typeof value === 'string' && HEX.test(value.trim())) palette[key] = value.trim().toUpperCase();
  }
  return palette;
}

function parseFont(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const font = raw.trim();
  return font && font.length <= MAX_FONT_LENGTH ? font : null;
}

function parseRadius(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > MAX_RADIUS) return null;
  return Math.round(raw);
}

export function parseAppearance(raw: unknown): WidgetAppearance {
  if (!isRecord(raw)) return EMPTY_APPEARANCE;
  const colors = isRecord(raw.colors) ? raw.colors : {};
  return {
    fontFamily: parseFont(raw.fontFamily),
    cornerRadius: parseRadius(raw.cornerRadius),
    colors: { light: parsePalette(colors.light), dark: parsePalette(colors.dark) },
  };
}
