/** Local color math: schemes and WCAG contrast. No network, no external service. */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Accepts "#rgb", "#rrggbb", "rgb" and "rrggbb" (with or without #). */
export function parseHex(input: string): Rgb | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return undefined;
  let h = m[1] as string;
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

export function toHex({ r, g, b }: Rgb): string {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255] as const;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hslToRgb({ h, s, l }: { h: number; s: number; l: number }): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return { r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255 };
}

export function rotateHue(hex: string, degrees: number): string {
  const rgb = parseHex(hex);
  if (!rgb) throw new Error(`not a color: ${hex}`);
  const hsl = rgbToHsl(rgb);
  return toHex(hslToRgb({ ...hsl, h: hsl.h + degrees }));
}

/** Linear mix of two colors, t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) throw new Error('not a color');
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

/** WCAG 2.x relative luminance. */
export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) throw new Error(`not a color: ${hex}`);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export interface Wcag {
  ratio: number;
  aa_normal: boolean;
  aa_large: boolean;
  aaa_normal: boolean;
  aaa_large: boolean;
}

export function wcag(a: string, b: string): Wcag {
  const ratio = contrastRatio(a, b);
  return { ratio: Math.round(ratio * 100) / 100, aa_normal: ratio >= 4.5, aa_large: ratio >= 3, aaa_normal: ratio >= 7, aaa_large: ratio >= 4.5 };
}

export const SCHEMES = ['analogous', 'complementary', 'split-complementary', 'triadic', 'tetradic', 'tints', 'tones', 'shades'] as const;
export type Scheme = (typeof SCHEMES)[number];

const STEPS = [0.2, 0.4, 0.6, 0.8];
const GRAY = '#808080';

/** The base color first, then the scheme colors. */
export function scheme(base: string, kind: Scheme): string[] {
  const b = toHex(parseHex(base) ?? (() => { throw new Error(`not a color: ${base}`); })());
  switch (kind) {
    case 'analogous':
      return [rotateHue(b, -30), b, rotateHue(b, 30)];
    case 'complementary':
      return [b, rotateHue(b, 180)];
    case 'split-complementary':
      return [b, rotateHue(b, 150), rotateHue(b, 210)];
    case 'triadic':
      return [b, rotateHue(b, 120), rotateHue(b, 240)];
    case 'tetradic':
      return [b, rotateHue(b, 90), rotateHue(b, 180), rotateHue(b, 270)];
    case 'tints':
      return [b, ...STEPS.map((t) => mix(b, '#ffffff', t))];
    case 'tones':
      return [b, ...STEPS.map((t) => mix(b, GRAY, t))];
    case 'shades':
      return [b, ...STEPS.map((t) => mix(b, '#000000', t))];
  }
}

export interface ColorInfo {
  hex: string;
  contrast_on_white: Wcag;
  contrast_on_black: Wcag;
  best_text_color: '#000000' | '#ffffff';
}

export function describeColor(hex: string): ColorInfo {
  const onWhite = wcag(hex, '#ffffff');
  const onBlack = wcag(hex, '#000000');
  return { hex, contrast_on_white: onWhite, contrast_on_black: onBlack, best_text_color: onWhite.ratio >= onBlack.ratio ? '#ffffff' : '#000000' };
}

/** Finds the first color in a text, for example in "palette for #3366ff" or "3366FF". */
export function findHexInText(text: string): string | undefined {
  for (const word of text.split(/[\s,;]+/)) {
    if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$|^[0-9a-f]{6}$/i.test(word)) return toHex(parseHex(word) as Rgb);
  }
  return undefined;
}
