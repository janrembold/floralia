/**
 * Die freie Bahn: eine glatte, interpolierende Kurve mit variabler Breite
 * durch 2–5 Punkte. Ihr geschützter Kern bleibt unbedruckt. Liegt ein
 * Endpunkt nahe am Bildrand, läuft die Bahn tangential über den Rand hinaus;
 * sonst endet sie mit runder Kappe im Bild.
 *
 * Abstandstest: räumlich indizierte Polylinie (Raster), exakter Abstand zur
 * nächsten Strecke. clearance() < 0 bedeutet: im geschützten Kern.
 */

import { catmullBezier, sampleBezierEven, segDist, type V } from './geom';
import { clamp, noise1, type Keyed } from './random';

export interface PathSample {
  x: number;
  y: number;
  /** Einheitstangente */
  tx: number;
  ty: number;
  /** halbe Breite */
  hw: number;
  /** Bogenlänge */
  s: number;
}

export interface Nearest {
  /** Abstand zur Mittellinie */
  d: number;
  /** halbe Breite am Fußpunkt */
  hw: number;
  /** +1 / -1: Seite der Bahn (Kreuzprodukt Tangente × Versatz) */
  side: number;
  tx: number;
  ty: number;
  /** Bogenlänge am Fußpunkt */
  s: number;
  fx: number;
  fy: number;
}

export interface FreePath {
  samples: PathSample[];
  length: number;
  maxHw: number;
  nearest(x: number, y: number): Nearest;
  /** Abstand zum Rand des geschützten Kerns (negativ = im Kern) */
  clearance(x: number, y: number): number;
  /** true, wenn alle Punkte der Strecke mindestens pad vom Kern entfernt sind */
  segmentClear(x1: number, y1: number, x2: number, y2: number, pad: number): boolean;
  /** Punkt und Normale bei Bogenlänge s */
  at(s: number): PathSample;
}

export interface PathOpts {
  W: number;
  H: number;
  margin: number;
  /** halbe Breite in Abhängigkeit von Bogenlänge s und Gesamtlänge */
  halfWidth: (s: number, length: number) => number;
  /** Enden nahe am Bildrand über den Rand hinaus verlängern (Standard: ja) */
  extend?: boolean;
}

/** Halbe Breite der freien Bahn: Grundbreite mit sanfter, seedabhängiger Schwankung (±30 %). */
export function bahnWidth(fullWidth: number, k: Keyed): (s: number) => number {
  const wobble = noise1(k, 'bahn-breite', 170);
  return (s) => (fullWidth / 2) * clamp(1 + 0.3 * wobble(s), 0.6, 1.4);
}

export function buildPath(pointsPx: V[], o: PathOpts): FreePath {
  const { W, H, margin } = o;
  const pts = pointsPx.map((p) => ({ ...p }));
  const short = Math.min(W, H);
  const nearEdge = (p: V) => Math.min(p.x, p.y, W - p.x, H - p.y) < short * 0.12;
  const far = Math.hypot(W, H) * 0.5 + margin * 2;
  // Enden tangential über den Rand verlängern
  if (pts.length >= 2 && o.extend !== false) {
    if (nearEdge(pts[0])) {
      const a = pts[0], b = pts[1];
      const L = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pts.unshift({ x: a.x + ((a.x - b.x) / L) * far, y: a.y + ((a.y - b.y) / L) * far });
    }
    const n = pts.length;
    if (nearEdge(pts[n - 1])) {
      const a = pts[n - 1], b = pts[n - 2];
      const L = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pts.push({ x: a.x + ((a.x - b.x) / L) * far, y: a.y + ((a.y - b.y) / L) * far });
    }
  }
  const bz = catmullBezier(pts);
  const raw = sampleBezierEven(bz, 3);
  const samples: PathSample[] = [];
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i > 0) s += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    const a = raw[Math.max(0, i - 1)];
    const b = raw[Math.min(raw.length - 1, i + 1)];
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    samples.push({ x: raw[i].x, y: raw[i].y, tx: (b.x - a.x) / L, ty: (b.y - a.y) / L, s, hw: 0 });
  }
  const length = s;
  for (const q of samples) q.hw = o.halfWidth(q.s, length);
  const maxHw = Math.max(...samples.map((q) => q.hw));
  // Kandidatenraster: je Zelle die Strecken, die für Punkte der Zelle die nächsten sein können.
  // Nahe der Bahn exakt (alle Strecken bis Mindestabstand + Zelldiagonale), fern der Bahn
  // genügt die nächste Strecke samt Nachbarn (Abweichung höchstens eine Zelldiagonale).
  const CELL = 24;
  const DIAG = CELL * Math.SQRT2;
  const gx0 = -margin * 2, gy0 = -margin * 2;
  const nx = Math.ceil((W + margin * 4) / CELL), ny = Math.ceil((H + margin * 4) / CELL);
  const nSeg = Math.max(1, samples.length - 1);
  const cand: Int32Array[] = new Array(nx * ny);
  const segD = new Float64Array(nSeg);
  // Maß je Strecke: Abstand zur Mittellinie minus lokale halbe Breite (Rand des Bands).
  // Schranken je Zelle: untere = d − max(hw) − Halbdiagonale, obere = d − min(hw) + Halbdiagonale.
  const hwLo = new Float64Array(nSeg), hwHi = new Float64Array(nSeg);
  for (let q = 0; q < nSeg; q++) {
    const a = samples[q], b = samples[Math.min(q + 1, samples.length - 1)];
    hwLo[q] = Math.min(a.hw, b.hw);
    hwHi[q] = Math.max(a.hw, b.hw);
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const cx = gx0 + (i + 0.5) * CELL, cy = gy0 + (j + 0.5) * CELL;
      let umin = Infinity, imin = 0;
      for (let q = 0; q < nSeg; q++) {
        const a = samples[q], b = samples[Math.min(q + 1, samples.length - 1)];
        const d = segDist(cx, cy, a.x, a.y, b.x, b.y).d;
        segD[q] = d;
        const u = d - hwLo[q] + DIAG / 2;
        if (u < umin) { umin = u; imin = q; }
      }
      const list: number[] = [];
      if (umin < 160) {
        for (let q = 0; q < nSeg; q++) if (segD[q] - hwHi[q] - DIAG / 2 <= umin + 0.5) list.push(q);
      } else {
        for (let q = Math.max(0, imin - 2); q <= Math.min(nSeg - 1, imin + 2); q++) list.push(q);
      }
      cand[j * nx + i] = Int32Array.from(list);
    }
  }
  const single = samples.length === 1;

  const nearest = (x: number, y: number): Nearest => {
    // nächster Punkt des Bands: kleinstes (Abstand − halbe Breite)
    let bd = Infinity, be = Infinity, bt = 0, bi = 0;
    const test = (i: number) => {
      const a = samples[i];
      const b = samples[Math.min(i + 1, samples.length - 1)];
      const q = segDist(x, y, a.x, a.y, b.x, b.y);
      const e = q.d - (a.hw + (b.hw - a.hw) * q.t);
      if (e < be) { be = e; bd = q.d; bt = q.t; bi = i; }
    };
    if (!single) {
      const ci = Math.floor((x - gx0) / CELL), cj = Math.floor((y - gy0) / CELL);
      if (ci >= 0 && cj >= 0 && ci < nx && cj < ny) {
        const list = cand[cj * nx + ci];
        for (let k = 0; k < list.length; k++) test(list[k]);
      } else for (let i = 0; i < nSeg; i++) test(i);
    } else bd = Math.hypot(x - samples[0].x, y - samples[0].y);
    const a = samples[bi];
    const b = samples[Math.min(bi + 1, samples.length - 1)];
    const fx = a.x + (b.x - a.x) * bt;
    const fy = a.y + (b.y - a.y) * bt;
    const tx = a.tx + (b.tx - a.tx) * bt;
    const ty = a.ty + (b.ty - a.ty) * bt;
    const tl = Math.hypot(tx, ty) || 1;
    const cross = (tx / tl) * (y - fy) - (ty / tl) * (x - fx);
    return {
      d: bd, hw: a.hw + (b.hw - a.hw) * bt, side: cross >= 0 ? 1 : -1,
      tx: tx / tl, ty: ty / tl, s: a.s + (b.s - a.s) * bt, fx, fy,
    };
  };
  const clearance = (x: number, y: number) => {
    const q = nearest(x, y);
    return q.d - q.hw;
  };
  // Sphere Tracing: Schrittweite = verbleibender Abstand zum Kern, daher wenige Auswertungen
  const segmentClear = (x1: number, y1: number, x2: number, y2: number, pad: number) => {
    const L = Math.hypot(x2 - x1, y2 - y1);
    let t = 0;
    for (let guard = 0; guard < 4000; guard++) {
      const px = L > 0 ? x1 + ((x2 - x1) * t) / L : x1;
      const py = L > 0 ? y1 + ((y2 - y1) * t) / L : y1;
      const c = clearance(px, py) - pad;
      if (c < 0) return false;
      if (t >= L) return true;
      t = Math.min(L, t + Math.max(0.5, c));
    }
    return true;
  };
  const at = (sq: number): PathSample => {
    const t = clamp(sq, 0, length);
    let lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (samples[m].s <= t) lo = m;
      else hi = m;
    }
    const a = samples[lo], b = samples[hi];
    const u = b.s > a.s ? (t - a.s) / (b.s - a.s) : 0;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, tx: a.tx, ty: a.ty, hw: a.hw + (b.hw - a.hw) * u, s: t };
  };
  return { samples, length, maxHw, nearest, clearance, segmentClear, at };
}

/** Hilfslinie für die Vorschau: x, y, halbe Breite (ausgedünnt). */
export function pathGuide(p: FreePath, step = 4): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.samples.length; i += step) out.push(p.samples[i].x, p.samples[i].y, p.samples[i].hw);
  const l = p.samples[p.samples.length - 1];
  out.push(l.x, l.y, l.hw);
  return out;
}
