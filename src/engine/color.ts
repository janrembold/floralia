/** Farbumrechnung: sRGB ↔ OKLab/OKLCH mit kontrollierter Rückführung in den sRGB-Gamut. */

export type RGB = [number, number, number];

export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function parseHex(hex: string): RGB {
  if (!HEX_RE.test(hex)) throw new Error(`Ungültiger Farbwert: ${hex}`);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function toHex([r, g, b]: RGB): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

/** Mischfunktion der Referenz (sRGB, kanalweise gerundet). */
export function mixClassic(a: string, b: string, f: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

const toLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export type Lab = [number, number, number];
export type Lch = [number, number, number];

export function linToOklab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToLin([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function hexToOklab(hex: string): Lab {
  const [r, g, b] = parseHex(hex);
  return linToOklab(toLinear(r), toLinear(g), toLinear(b));
}

export function hexToOklch(hex: string): Lch {
  const [L, a, b] = hexToOklab(hex);
  return [L, Math.hypot(a, b), Math.atan2(b, a)];
}

const inGamut = (lin: number[]) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** OKLCH → sRGB-Hex. Außerhalb des Gamuts wird nur die Chroma reduziert (Helligkeit und Ton bleiben). */
export function oklchToHex(L: number, C: number, h: number): string {
  L = Math.max(0, Math.min(1, L));
  const make = (c: number) => oklabToLin([L, c * Math.cos(h), c * Math.sin(h)]);
  let lin = make(C);
  if (!inGamut(lin)) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(make(mid))) lo = mid;
      else hi = mid;
    }
    lin = make(lo);
  }
  return toHex(lin.map((v) => fromLinear(Math.max(0, Math.min(1, v)))) as RGB);
}

export function mixOklab(a: string, b: string, f: number): string {
  const A = hexToOklab(a);
  const B = hexToOklab(b);
  const lab: Lab = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
  const lin = oklabToLin(lab);
  return toHex(lin.map((v) => fromLinear(Math.max(0, Math.min(1, v)))) as RGB);
}

/** Wahrgenommene Helligkeitsdifferenz (OKLab-L) zweier Farben. */
export function lightnessGap(a: string, b: string): number {
  return Math.abs(hexToOklab(a)[0] - hexToOklab(b)[0]);
}

export function deltaE(a: string, b: string): number {
  const A = hexToOklab(a);
  const B = hexToOklab(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}
