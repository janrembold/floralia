/**
 * Zufallsquellen der Engine 2.
 *
 * "floralia-prng-2": jeder Zufallswert wird aus einem stabilen Schlüssel
 * abgeleitet, getrennt nach
 *   Projektseed · Algorithmusversion · Bildtyp · Abschnitt · Objekt-ID · Merkmal.
 * hashKey(): FNV-1a über die UTF-16-Codeeinheiten des Schlüssels, danach
 * Murmur3-Finalizer. stream(): mulberry32 auf diesem Hash.
 *
 * Ein Wert hängt dadurch nie von der Zahl vorher gezogener Werte anderer
 * Objekte ab. Regler, die nur Aktivierung oder Farbe steuern, verschieben
 * keine Geometrie. Math.random wird in der Bildberechnung nirgends verwendet.
 */

export const PRNG_VERSION = 'floralia-prng-2';
/** Algorithmusversion der Geometrie. Jede Änderung, die Koordinaten verschiebt, erhöht sie. */
export const ALGORITHM_VERSION = 'geo-2.0';

export type Rng = () => number;

function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Stabiler 32-Bit-Hash eines Schlüssels aus beliebigen Teilen. */
export function hashKey(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  const str = parts.join('|');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return fmix32(h >>> 0);
}

/** mulberry32 – kleiner, gut verteilter 32-Bit-Generator. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Schlüsselraum eines Bildes: Seed und Bildtyp sind fest, Abschnitt,
 * Objekt-ID und Merkmal werden je Aufruf angegeben.
 */
export interface Keyed {
  /** Zufallsstrom für Abschnitt / Objekt / Merkmal */
  stream(section: string, id: string | number, feature: string): Rng;
  /** Einzelwert in [0, 1) */
  unit(section: string, id: string | number, feature: string): number;
}

export function keyed(seed: number, kind: string): Keyed {
  const base = [PRNG_VERSION, ALGORITHM_VERSION, seed, kind];
  return {
    stream: (section, id, feature) => mulberry32(hashKey(...base, section, id, feature)),
    unit: (section, id, feature) => hashKey(...base, section, id, feature) / 4294967296,
  };
}

/** Seed aus einem frei gewählten Text – lokal berechnet, reproduzierbar. Keine sichere Anonymisierung. */
export function seedFromText(text: string): number {
  const norm = text.normalize('NFC').trim();
  return hashKey('floralia-textseed-1', norm) % 1000000;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const range = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();
/** Annähernd normalverteilt (Summe aus drei Gleichverteilungen), Bereich ≈ [-1, 1]. */
export const soft = (rng: Rng) => (rng() + rng() + rng() - 1.5) / 1.5;

/** Glattes 2D-Value-Noise (bikubisch interpoliertes Gitter), deterministisch je Schlüssel. Bereich ≈ [-1, 1]. */
export function valueNoise(k: Keyed, section: string, cell: number): (x: number, y: number) => number {
  const at = (i: number, j: number) => k.unit(section, `${i},${j}`, 'n') * 2 - 1;
  return (x, y) => {
    const fx = x / cell;
    const fy = y / cell;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    const a = at(i, j);
    const b = at(i + 1, j);
    const c = at(i, j + 1);
    const d = at(i + 1, j + 1);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  };
}

/** 1D-Value-Noise entlang einer Bogenlänge. */
export function noise1(k: Keyed, section: string, cell: number): (s: number) => number {
  const at = (i: number) => k.unit(section, i, 'n1') * 2 - 1;
  return (s) => {
    const f = s / cell;
    const i = Math.floor(f);
    const u = f - i;
    const su = u * u * (3 - 2 * u);
    return at(i) + (at(i + 1) - at(i)) * su;
  };
}
