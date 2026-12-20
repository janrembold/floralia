import { PARAM_SPECS, visibleParams, type Group, type ParamKey, type Settings } from '../engine/params';
import { clamp, hashKey, mulberry32, type Rng } from '../engine/random';
import type { LineageEntry } from './project';

/**
 * Interaktive Auswahl: neun kleine Varianten, zwei Favoriten, Kombination
 * verträglicher Parametergruppen mit begrenzter Mutation.
 *
 * Deterministisch: Kandidaten hängen nur vom Ausgangszustand, der Runde und
 * den Entscheidungen der Person ab (welche Favoriten, welche Basis, was
 * festgehalten wird). Kein Math.random.
 */

export interface KeepOptions {
  /** Bahn, Startpunkte, Zentrum, Schwerpunkt und Gruppeneingriffe festhalten */
  features: boolean;
  /** Palette festhalten */
  palette: boolean;
  /** Freiraum festhalten (Bahnbreite, Randverdichtung) */
  space: boolean;
}

export const KEEP_DEFAULT: KeepOptions = { features: true, palette: true, space: true };

export interface Candidate {
  id: string;
  settings: Settings;
  /** Eltern (bei Kombination) */
  parents: [string, string] | null;
  adopted: Record<string, 'A' | 'B'>;
  mutated: { key: string; from: number; to: number }[];
  kept: string[];
}

const SPACE_KEYS: ParamKey[] = ['pathWidth', 'edgeDensity'];
/** Parametergruppen, die als Ganzes übernommen werden */
export const PARAM_GROUPS: { id: Group; label: string }[] = [
  { id: 'wachstum', label: 'Wachstum' },
  { id: 'kreise', label: 'Kreise' },
  { id: 'farbe', label: 'Farbe und Linie' },
  { id: 'komposition', label: 'Komposition' },
  { id: 'bildtyp', label: 'Bildtyp' },
];

function keptList(keep: KeepOptions): string[] {
  const k: string[] = [];
  if (keep.features) k.push('Bahn, Startpunkte, Zentrum, Schwerpunkt, Gruppeneingriffe');
  if (keep.palette) k.push('Palette');
  if (keep.space) k.push('Freiraum (Bahnbreite, Randverdichtung)');
  return k;
}

const stateHash = (s: Settings) => hashKey('evolve', JSON.stringify(s));

/** Verändert einen Regler innerhalb seiner Grenzen um höchstens `amount` × Spannweite. */
function mutateValue(key: ParamKey, v: number, rng: Rng, amount: number): number {
  const spec = PARAM_SPECS.find((p) => p.key === key)!;
  const span = spec.max - spec.min;
  const next = clamp(v + (rng() * 2 - 1) * amount * span, spec.min, spec.max);
  return Math.round(next / spec.step) * spec.step;
}

function mutate(s: Settings, rng: Rng, amount: number, keep: KeepOptions, skip: Set<ParamKey>, record: Candidate['mutated']): Settings {
  const params = { ...s.params };
  for (const spec of visibleParams(s.kind)) {
    if (skip.has(spec.key)) continue;
    if (keep.space && SPACE_KEYS.includes(spec.key)) continue;
    if (spec.key === 'crop') continue;
    // nicht jeder Regler wird in jeder Variante bewegt
    if (rng() > 0.45) continue;
    const from = params[spec.key];
    const to = mutateValue(spec.key, from, rng, amount);
    if (to !== from) {
      params[spec.key] = to;
      record.push({ key: spec.key, from, to });
    }
  }
  return { ...s, params };
}

function releaseFeatures(s: Settings, keep: KeepOptions): Settings {
  if (keep.features) return s;
  return { ...s, path: null, starts: null, startsB: null, center: null, emphasis: null, overrides: {} };
}

/** Erste Runde: neun Varianten des aktuellen Zustands. */
export function firstRound(base: Settings, keep: KeepOptions, round = 0, paletteIds: string[] = []): Candidate[] {
  const h = stateHash(base);
  const out: Candidate[] = [];
  for (let i = 0; i < 9; i++) {
    const rng = mulberry32(hashKey('runde', h, round, i));
    const mutated: Candidate['mutated'] = [];
    let s: Settings = { ...base };
    // Variante 0 behält den Seed (Vergleich), alle anderen erhalten einen neuen Seed
    if (i > 0) {
      s.seed = Math.floor(rng() * 1e6);
      if (s.kind === 'begegnung') s.seedB = Math.floor(rng() * 1e6);
    }
    s = releaseFeatures(s, keep);
    s = mutate(s, rng, i === 0 ? 0.1 : 0.16, keep, new Set(), mutated);
    if (!keep.palette && paletteIds.length && i > 0) s.paletteId = paletteIds[Math.floor(rng() * paletteIds.length)];
    out.push({ id: `r${round}-v${i + 1}`, settings: s, parents: null, adopted: {}, mutated, kept: keptList(keep) });
  }
  return out;
}

/**
 * Kombination zweier Favoriten. `basis` bestimmt die Grundkomposition
 * (Seed, Bahn, Startpunkte, Seitenverhältnis) – diese Wahl trifft die Person.
 * Parametergruppen werden je Kind von A oder B übernommen und dann
 * innerhalb der Reglergrenzen leicht verändert.
 */
export function combine(a: Candidate, b: Candidate, basis: 'A' | 'B', keep: KeepOptions, round: number): Candidate[] {
  if (a.settings.kind !== b.settings.kind) throw new Error('Nur Varianten desselben Bildtyps lassen sich kombinieren.');
  const base = basis === 'A' ? a.settings : b.settings;
  const h = hashKey('kombination', stateHash(a.settings), stateHash(b.settings), basis, round, JSON.stringify(keep));
  const out: Candidate[] = [];
  for (let i = 0; i < 9; i++) {
    const rng = mulberry32(hashKey(h, i));
    const adopted: Record<string, 'A' | 'B'> = {};
    const params = { ...base.params };
    for (const g of PARAM_GROUPS) {
      const from: 'A' | 'B' = rng() < 0.5 ? 'A' : 'B';
      adopted[g.id] = from;
      const src = from === 'A' ? a.settings : b.settings;
      for (const spec of PARAM_SPECS) {
        if (spec.group !== g.id) continue;
        if (keep.space && SPACE_KEYS.includes(spec.key)) continue;
        params[spec.key] = src.params[spec.key];
      }
    }
    const paletteFrom: 'A' | 'B' = keep.palette ? basis : rng() < 0.5 ? 'A' : 'B';
    adopted.palette = paletteFrom;
    const pal = paletteFrom === 'A' ? a.settings : b.settings;
    let s: Settings = { ...base, params, paletteId: pal.paletteId, customColors: pal.customColors };
    const mutated: Candidate['mutated'] = [];
    // erste Kombination ohne Mutation, damit die reine Mischung sichtbar bleibt
    if (i > 0) s = mutate(s, rng, 0.08, keep, new Set(), mutated);
    if (i >= 6) {
      // drei Kinder mit neuem Seed innerhalb derselben Einstellungen
      s = { ...s, seed: Math.floor(rng() * 1e6) };
      s = releaseFeatures(s, keep);
    }
    out.push({ id: `r${round}-k${i + 1}`, settings: s, parents: [a.id, b.id], adopted: { ...adopted, basis }, mutated, kept: keptList(keep) });
  }
  return out;
}

export function lineageOf(c: Candidate): LineageEntry {
  return {
    id: c.id,
    parents: c.parents ?? ['aktueller Zustand', 'aktueller Zustand'],
    seed: c.settings.seed,
    adopted: c.adopted,
    mutated: c.mutated,
    kept: c.kept,
  };
}
