import {
  Hct,
  argbFromHex,
  blueFromArgb,
  greenFromArgb,
  hexFromArgb,
  redFromArgb,
} from '@material/material-color-utilities';

export type HexColor = `#${string}`;

export function normalizeHex(hex: string): HexColor {
  const cleaned = hex.trim().toUpperCase();
  return (cleaned.startsWith('#') ? cleaned : `#${cleaned}`) as HexColor;
}

export function isValidHex6(hex: string): hex is HexColor {
  return /^#[0-9A-F]{6}$/.test(hex.trim().toUpperCase());
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const argb = argbFromHex(hex);
  return {
    r: redFromArgb(argb),
    g: greenFromArgb(argb),
    b: blueFromArgb(argb),
  };
}

export function rgbToHex(r: number, g: number, b: number): HexColor {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const hex =
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0').toUpperCase())
      .join('');
  return hex as HexColor;
}

export function hexToRgbaString(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, Math.round(alpha * 100) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function alphaComposite(fgHex: string, alpha: number, bgHex: string): HexColor {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  return rgbToHex(
    fg.r * alpha + bg.r * (1 - alpha),
    fg.g * alpha + bg.g * (1 - alpha),
    fg.b * alpha + bg.b * (1 - alpha),
  );
}

function linearizeChannel(channel255: number): number {
  const c = channel255 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function unlinearizeChannel(linear: number): number {
  const clamped = Math.max(0, Math.min(1, linear));
  const srgb =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(srgb * 255);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

/** WCAG 2.x contrast ratio (L1 + 0.05) / (L2 + 0.05). */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Converts sRGB hex to OKLab (L, a, b) per Björn Ottosson's specification. */
export function hexToOklab(hex: string): { L: number; a: number; b: number } {
  const { r, g, b } = hexToRgb(hex);
  const lr = linearizeChannel(r);
  const lg = linearizeChannel(g);
  const lb = linearizeChannel(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function oklabToHex(lab: { L: number; a: number; b: number }): HexColor {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return rgbToHex(unlinearizeChannel(lr), unlinearizeChannel(lg), unlinearizeChannel(lb));
}

export function oklabDistance(hexA: string, hexB: string): number {
  const a = hexToOklab(hexA);
  const b = hexToOklab(hexB);
  return Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b);
}

export function interpolateOklabHex(hexA: string, hexB: string, t: number): HexColor {
  const a = hexToOklab(hexA);
  const b = hexToOklab(hexB);
  const clampedT = Math.max(0, Math.min(1, t));
  return oklabToHex({
    L: a.L + (b.L - a.L) * clampedT,
    a: a.a + (b.a - a.a) * clampedT,
    b: a.b + (b.b - a.b) * clampedT,
  });
}

export function hctToHex(hue: number, chroma: number, tone: number): HexColor {
  const h = ((hue % 360) + 360) % 360;
  const c = Math.max(0, chroma);
  const t = Math.max(0, Math.min(100, tone));
  const argb = Hct.from(h, c, t).toInt();
  return normalizeHex(hexFromArgb(argb));
}

export function hexToHct(hex: string): Hct {
  return Hct.fromInt(argbFromHex(hex));
}

/**
 * Deterministic tone search enforcing WCAG 2.x >= minRatio against all backgrounds.
 * Preserves foreground hue and chroma while stepping tone away from background luminance.
 */
export function enforceContrast(params: {
  fgHex: HexColor;
  backgrounds: readonly HexColor[];
  minRatio: number;
}): { hex: HexColor; adjusted: boolean } {
  const passesAll = (candidate: string) =>
    params.backgrounds.every((bg) => contrastRatio(candidate, bg) >= params.minRatio);

  if (passesAll(params.fgHex)) {
    return { hex: params.fgHex, adjusted: false };
  }

  const hct = hexToHct(params.fgHex);
  const avgBgLum =
    params.backgrounds.reduce((sum, bg) => sum + relativeLuminance(bg), 0) /
    Math.max(1, params.backgrounds.length);

  // Move darker if background is light, lighter if background is dark; try fallback opposite direction too.
  const primaryDir = avgBgLum >= 0.35 ? -1 : 1;
  const startTone = Math.round(hct.tone);

  for (const dir of [primaryDir, -primaryDir]) {
    for (let step = 1; step <= 100; step += 1) {
      const candidateTone = startTone + dir * step;
      if (candidateTone < 0 || candidateTone > 100) break;
      const candidateHex = hctToHex(hct.hue, hct.chroma, candidateTone);
      if (passesAll(candidateHex)) {
        return { hex: candidateHex, adjusted: true };
      }
    }
  }

  // Absolute fallback to pure black or white (guaranteed pass for any mid-tone background)
  const black = '#000000' as HexColor;
  const white = '#FFFFFF' as HexColor;
  const blackMin = Math.min(...params.backgrounds.map((bg) => contrastRatio(black, bg)));
  const whiteMin = Math.min(...params.backgrounds.map((bg) => contrastRatio(white, bg)));
  return {
    hex: blackMin >= whiteMin ? black : white,
    adjusted: true,
  };
}
