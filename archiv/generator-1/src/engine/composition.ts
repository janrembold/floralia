import { clamp, hashKey, stream, unit } from './random';
import type { Variant } from './params';

/**
 * Bildkomposition: niedrig aufgelöstes, deterministisches Gewichtsfeld aus
 * 3–6 elliptischen Zielregionen, weichen Ausschlusszonen und korreliertem
 * Rauschen. Die Ellipsen sind reine Rechenhilfen – im Bild bleiben alle
 * Blüten Kreise.
 */

export interface Region {
  /** normalisiertes Zentrum */
  u: number;
  v: number;
  /** normalisierte Halbachsen */
  ru: number;
  rv: number;
  weight: number;
}

export interface CompositionSpec {
  trunkU: number;
  /** Neigung des Stamms in Radiant (positiv = nach rechts) */
  lean: number;
  regions: Region[];
  /** geschützte Fläche unten Mitte und seitliche Ruhezone */
  exclusions: Region[];
  /** Randäste, die von außen ins Bild ragen: Startpunkt (normalisiert) und Richtung */
  edgeRoots: { u: number; v: number; angle: number; length: number; width: number }[];
  hangingShare: number;
}

export interface Field {
  cols: number;
  rows: number;
  width: number;
  height: number;
  /** Kronengewicht 0–1 (mit Ausschluss verrechnet) */
  weight: Float32Array;
  /** Ausschluss 0–1 */
  exclusion: Float32Array;
  spec: CompositionSpec;
}

const BASE: Record<Variant, Omit<CompositionSpec, 'exclusions'> & { calmSide: number }> = {
  'weite-krone': {
    trunkU: 0.4,
    lean: 0.07,
    regions: [
      { u: 0.2, v: 0.3, ru: 0.2, rv: 0.2, weight: 1 },
      { u: 0.5, v: 0.13, ru: 0.2, rv: 0.13, weight: 0.85 },
      { u: 0.8, v: 0.26, ru: 0.19, rv: 0.2, weight: 0.75 },
      { u: 0.06, v: 0.55, ru: 0.12, rv: 0.16, weight: 0.55 },
      { u: 0.97, v: 0.5, ru: 0.08, rv: 0.13, weight: 0.4 },
    ],
    edgeRoots: [{ u: -0.03, v: 0.82, angle: -0.95, length: 0.26, width: 0.36 }],
    hangingShare: 0.12,
    calmSide: 1,
  },
  'seitlicher-zweig': {
    trunkU: 0.37,
    lean: 0.16,
    regions: [
      { u: 0.74, v: 0.24, ru: 0.24, rv: 0.22, weight: 1 },
      { u: 0.95, v: 0.48, ru: 0.12, rv: 0.2, weight: 0.85 },
      { u: 0.5, v: 0.1, ru: 0.16, rv: 0.1, weight: 0.65 },
      { u: 0.16, v: 0.24, ru: 0.13, rv: 0.12, weight: 0.45 },
    ],
    edgeRoots: [
      { u: -0.03, v: 0.4, angle: -0.22, length: 0.3, width: 0.42 },
      { u: 1.03, v: 0.86, angle: -2.25, length: 0.2, width: 0.3 },
    ],
    hangingShare: 0.16,
    calmSide: 0,
  },
  'haengender-garten': {
    trunkU: 0.43,
    lean: -0.05,
    regions: [
      { u: 0.26, v: 0.16, ru: 0.24, rv: 0.13, weight: 1 },
      { u: 0.7, v: 0.13, ru: 0.24, rv: 0.12, weight: 0.95 },
      { u: 0.08, v: 0.42, ru: 0.1, rv: 0.2, weight: 0.5 },
      { u: 0.92, v: 0.38, ru: 0.1, rv: 0.22, weight: 0.55 },
      { u: 0.5, v: 0.36, ru: 0.12, rv: 0.08, weight: 0.35 },
    ],
    edgeRoots: [{ u: 1.03, v: 0.2, angle: Math.PI - 0.12, length: 0.22, width: 0.34 }],
    hangingShare: 0.38,
    calmSide: 1,
  },
};

export function compositionSpec(seed: number, variant: Variant, aspectRatio: number): CompositionSpec {
  const b = BASE[variant];
  const r = stream(seed, 'komposition', variant);
  const j = (s: number) => (r() - 0.5) * 2 * s;
  // Hochformate: Krone etwas tiefer und schmaler verteilen
  const portrait = aspectRatio < 1;
  const regions = b.regions.map((g) => ({
    u: clamp(g.u + j(0.05), -0.05, 1.05),
    v: clamp(g.v + j(0.04) + (portrait ? 0.04 : 0), 0, 0.8),
    ru: g.ru * (0.85 + r() * 0.3),
    rv: g.rv * (0.85 + r() * 0.3) * (portrait ? 1.25 : 1),
    weight: g.weight * (0.85 + r() * 0.3),
  }));
  // Seitliche Ruhezone: Seite aus der Variante, Höhe aus dem Seed
  const calmU = b.calmSide ? 0.9 + j(0.03) : 0.1 + j(0.03);
  const exclusions: Region[] = [
    { u: 0.55 + j(0.04), v: 0.86, ru: 0.2, rv: 0.24, weight: 1 },
    { u: calmU, v: 0.66 + j(0.06), ru: 0.07, rv: 0.12, weight: 0.8 },
  ];
  return {
    trunkU: b.trunkU + j(0.015),
    lean: b.lean + j(0.03),
    regions,
    exclusions,
    edgeRoots: b.edgeRoots,
    hangingShare: b.hangingShare,
  };
}

function valueNoise(seed: number, layer: string, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const g = (a: number, b: number) => unit(seed, 'rauschen', layer, a, b);
  const top = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * s(fx);
  const bot = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * s(fx);
  return top + (bot - top) * s(fy);
}

const ellipse = (g: Region, u: number, v: number) => {
  const du = (u - g.u) / g.ru;
  const dv = (v - g.v) / g.rv;
  return Math.exp(-(du * du + dv * dv));
};

export function buildField(seed: number, spec: CompositionSpec, width: number, height: number, freeSpace: number): Field {
  const cols = 48;
  const rows = Math.max(12, Math.round((48 * height) / width));
  const weight = new Float32Array(cols * rows);
  const exclusion = new Float32Array(cols * rows);
  const nkey = hashKey(seed, 'feld');
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols;
      const v = (j + 0.5) / rows;
      let w = 0;
      for (const g of spec.regions) w = Math.max(w, g.weight * ellipse(g, u, v)) + 0.15 * g.weight * ellipse(g, u, v);
      const n = 0.65 * valueNoise(nkey, 'a', u * 5, v * 4) + 0.35 * valueNoise(nkey, 'b', u * 11, v * 9);
      w = w * (0.72 + 0.56 * n);
      let ex = 0;
      for (const e of spec.exclusions) ex = Math.max(ex, e.weight * ellipse(e, u, v) ** 1.4);
      exclusion[j * cols + i] = ex;
      weight[j * cols + i] = clamp(w * (1 - freeSpace * ex), 0, 1.5);
    }
  }
  return { cols, rows, width, height, weight, exclusion, spec };
}

function sample(arr: Float32Array, f: Field, x: number, y: number): number {
  const gx = clamp((x / f.width) * f.cols - 0.5, 0, f.cols - 1);
  const gy = clamp((y / f.height) * f.rows - 0.5, 0, f.rows - 1);
  const i = Math.floor(gx);
  const j = Math.floor(gy);
  const i1 = Math.min(i + 1, f.cols - 1);
  const j1 = Math.min(j + 1, f.rows - 1);
  const tx = gx - i;
  const ty = gy - j;
  const a = arr[j * f.cols + i] + (arr[j * f.cols + i1] - arr[j * f.cols + i]) * tx;
  const b = arr[j1 * f.cols + i] + (arr[j1 * f.cols + i1] - arr[j1 * f.cols + i]) * tx;
  return a + (b - a) * ty;
}

export const fieldWeight = (f: Field, x: number, y: number) => sample(f.weight, f, x, y);
export const fieldExclusion = (f: Field, x: number, y: number) => sample(f.exclusion, f, x, y);
