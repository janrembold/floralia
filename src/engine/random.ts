/**
 * Zufallsquellen.
 *
 * Klassik: exakt der lineare Kongruenzgenerator der HTML-Referenz
 *   s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2^32
 *
 * Studio: "floralia-prng-1" – schlüsselbasiert und versioniert.
 *   Jeder Zufallswert wird aus einem stabilen Schlüssel abgeleitet
 *   (Seed, Ebene, Astpfad, Knotennummer, Blüten-ID, Merkmal …).
 *   hashKey(): FNV-1a über die UTF-16-Codeeinheiten des Schlüssels,
 *   anschließend Murmur3-Finalizer. stream(): mulberry32 auf dem Hash.
 *   Dadurch hängt ein Wert nie von der Anzahl vorher gezogener Werte
 *   anderer Objekte ab; Regler, die nur Aktivierung oder Farbe steuern,
 *   verschieben keine Geometrie.
 *
 * Math.random wird in der Bildberechnung nirgends verwendet.
 */

export const STUDIO_PRNG_VERSION = 'floralia-prng-1';

export type Rng = () => number;

/** LCG der Referenz – identische 32-Bit-Arithmetik inklusive Überlauf. */
export function classicRng(seed: number): Rng {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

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

/** Zufallsstrom für einen stabilen Schlüssel. */
export function stream(...parts: (string | number)[]): Rng {
  return mulberry32(hashKey(STUDIO_PRNG_VERSION, ...parts));
}

/** Einzelner Wert in [0, 1) für einen Schlüssel. */
export function unit(...parts: (string | number)[]): number {
  return hashKey(STUDIO_PRNG_VERSION, ...parts) / 4294967296;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const range = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();
/** Annähernd normalverteilt (Summe aus drei Gleichverteilungen), Bereich ≈ [-1, 1]. */
export const soft = (rng: Rng) => (rng() + rng() + rng() - 1.5) / 1.5;
