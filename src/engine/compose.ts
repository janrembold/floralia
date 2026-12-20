/**
 * Gemeinsame Zwischenstufe aller Bildtypen: räumliche Felder, Skelette,
 * Kandidaten für Kreisgruppen, Verbindungslinien und Hintergrundlinien.
 * Diese Stufe kennt keine Farben und keine Mengenregler.
 */

import { colonize, extractBranches, assignThresholds, type Branch, type ColonizeOpts, type Node } from './colonize';
import type { V } from './geom';
import type { Family } from './packing';
import type { FreePath } from './path';
import { noise1, type Keyed } from './random';
import type { Pt } from './params';

export const GEOMETRY_MARGIN = 130;

export interface Skeleton {
  key: string;
  nodes: Node[];
  branches: Branch[];
  leaves: number[];
  branchOf: Int32Array;
  /** Stärke je Wurzel 0–1 */
  strengths: number[];
  /** Breitenfaktor dieses Skeletts (Begegnung: fein gegen ruhig) */
  widthScale: number;
  /** Stammbreiten-Exponent-Verschiebung */
  taperShift: number;
}

export type Recipe = 'insel' | 'mineral' | 'punkt' | 'ring' | 'koerper' | 'buendel' | 'offen' | 'paar' | 'saum';

/** Kandidat einer Kreisgruppe (Lage und Größe fest, Inhalt folgt den Kreis-Reglern). */
export interface GroupSeed {
  id: string;
  cx: number;
  cy: number;
  R: number;
  recipe: Recipe;
  family: Family;
  accentRank: number;
  accentAlways?: boolean;
  threshold: number;
  anchor: string | null;
  layer: 'gruppen' | 'saum';
  /** Zahl der Samen/Kreise relativ zum Regler */
  nFactor: number;
  /** Packungsdichte: Abstandsfaktor */
  gapFactor: number;
  /** feste Kreise (relativ), z. B. Saum; dann keine Packung */
  preset?: { dx: number; dy: number; r: number }[];
}

export interface Link {
  id: string;
  /** Punkte des Spiralzugs */
  pts: V[];
  threshold: number;
}

export interface BgItem {
  id: string;
  kind: 'curve' | 'dot';
  /** curve: Bézierkette; dot: cx, cy, r */
  data: number[];
  /** 0–1, Grundstärke */
  weight: number;
}

export interface Composition {
  W: number;
  H: number;
  path: FreePath;
  skeletons: Skeleton[];
  links: Link[];
  seeds: GroupSeed[];
  background: BgItem[];
  /** wirksame Griffpositionen (normalisiert) */
  anchors: { path: Pt[]; starts: Pt[]; startsB: Pt[]; center: Pt | null; emphasis: Pt };
  /** Verschiebung der Bahn durch einen Regler (Begegnung: Verhältnis), normalisiert */
  pathOffset: Pt;
  /** Äste, die nach dem Glätten am Freiraum gekürzt wurden (Diagnose) */
  notes: string[];
}

/** Skelett aus Space Colonization, Ästen und Aktivierungsschwellen. */
export function grow(key: string, o: ColonizeOpts, opts: { widthScale: number; taperShift: number; alwaysGen0: boolean; rootIds: string[] }): Skeleton {
  const nodes = colonize(o);
  const { branches, leaves, branchOf } = extractBranches(nodes, opts.rootIds);
  // Score: tragende Teilstruktur zuerst; kleiner stabiler Anteil der ID
  assignThresholds(branches, (b) => b.load * 1000 - b.gen * 10 - (b.nodes[0] ?? 0) * 1e-6, opts.alwaysGen0);
  return { key, nodes, branches, leaves, branchOf, strengths: o.starts.map((s) => s.strength), widthScale: opts.widthScale, taperShift: opts.taperShift };
}

export const toPx = (p: Pt, W: number, H: number): V => ({ x: p.x * W, y: p.y * H });
export const toNorm = (v: V, W: number, H: number): Pt => ({ x: v.x / W, y: v.y / H });

/** Rang-Schwellen: sortiert nach Score (absteigend), Gleichstand nach ID. */
export function rankThresholds<T extends { id: string }>(items: T[], score: (t: T) => number): Map<string, number> {
  const sorted = [...items].sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1));
  const m = new Map<string, number>();
  sorted.forEach((t, i) => m.set(t.id, (i + 1) / Math.max(1, sorted.length)));
  return m;
}

/** Nächster Knoten eines Skeletts (Raster-frei, für einmalige Zuordnungen mit kleinem n). */
export class NodeIndex {
  private cell = 40;
  private map = new Map<string, number[]>();
  constructor(private nodes: Node[]) {
    nodes.forEach((n, i) => {
      const k = `${Math.floor(n.x / this.cell)},${Math.floor(n.y / this.cell)}`;
      const a = this.map.get(k);
      if (a) a.push(i);
      else this.map.set(k, [i]);
    });
  }
  nearest(x: number, y: number, maxR: number): { i: number; d: number } {
    let best = { i: -1, d: Infinity };
    const c = this.cell;
    const steps = Math.ceil(maxR / c);
    const ci = Math.floor(x / c);
    const cj = Math.floor(y / c);
    for (let ring = 0; ring <= steps; ring++) {
      for (let i = ci - ring; i <= ci + ring; i++) {
        for (let j = cj - ring; j <= cj + ring; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
          const a = this.map.get(`${i},${j}`);
          if (!a) continue;
          for (const k of a) {
            const d = Math.hypot(this.nodes[k].x - x, this.nodes[k].y - y);
            if (d < best.d || (d === best.d && k < best.i)) best = { i: k, d };
          }
        }
      }
      if (best.d <= ring * c) break;
    }
    return best.d <= maxR ? best : { i: -1, d: Infinity };
  }
}

/**
 * Saum: dünner, stellenweise unterbrochener Lauf kleiner Kreise beidseits
 * der Bahn, knapp außerhalb ihres Kerns. Jeder zusammenhängende Lauf ist eine
 * Gruppe mit stabiler ID (Seite und Laufnummer).
 */
export function makeSaum(path: FreePath, k: Keyed, edge: number, W: number, H: number, near: (x: number, y: number, s: number, side: number) => boolean): GroupSeed[] {
  const out: GroupSeed[] = [];
  if (edge <= 0) return out;
  const M = GEOMETRY_MARGIN;
  const gaps = noise1(k, 'saum-luecken', 46);
  const spacing = 14 - 7 * edge;
  for (const side of [1, -1]) {
    let run: { x: number; y: number; r: number }[] = [];
    let runId = 0;
    const tag = side > 0 ? 'l' : 'r';
    const flush = () => {
      if (run.length >= 2) {
        const cx = run.reduce((a, q) => a + q.x, 0) / run.length;
        const cy = run.reduce((a, q) => a + q.y, 0) / run.length;
        const R = Math.max(...run.map((q) => Math.hypot(q.x - cx, q.y - cy) + q.r));
        out.push({
          id: `saum-${tag}${runId}`, cx, cy, R, recipe: 'saum', family: side > 0 ? 'main' : 'companion', accentRank: 99,
          threshold: -1, anchor: null, layer: 'saum', nFactor: run.length, gapFactor: 1,
          preset: run.map((q) => ({ dx: q.x - cx, dy: q.y - cy, r: q.r })),
        });
      }
      run = [];
      runId++;
    };
    for (let sq = 0; sq < path.length; sq += spacing) {
      const q = path.at(sq);
      const nx = -q.ty * side;
      const ny = q.tx * side;
      const rr = 1.1 + 1.4 * k.unit('saum', `${tag}${Math.round(sq * 10)}`, 'r') * (0.6 + 0.4 * edge);
      const off = q.hw + rr + 2.5 + 2 * (1 + gaps(sq + side * 999));
      const x = q.x + nx * off;
      const y = q.y + ny * off;
      const open = gaps(sq + side * 400) > 0.35 - 0.5 * edge;
      const inView = x > -M && x < W + M && y > -M && y < H + M;
      if (inView && open && near(x, y, sq, side)) run.push({ x, y, r: rr });
      else flush();
    }
    flush();
  }
  return out;
}
