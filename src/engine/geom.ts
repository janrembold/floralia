/** Geometrische Grundfunktionen: Raster, Kurven, Abstände, Poisson-Disk, Delaunay. Unabhängig von DOM und UI. */

import type { Rng } from './random';

export interface V {
  x: number;
  y: number;
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);

/** Abstand eines Punkts zu einer Strecke, dazu Parameter t ∈ [0, 1]. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): { d: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}

/* ------------------------------------------------------------------ */
/* Räumliches Raster                                                   */
/* ------------------------------------------------------------------ */

export class Grid<T> {
  private cells = new Map<number, T[]>();
  constructor(readonly cell: number) {}
  private key(i: number, j: number) {
    return (i + 32768) * 65536 + (j + 32768);
  }
  add(x: number, y: number, item: T) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    let a = this.cells.get(k);
    if (!a) this.cells.set(k, (a = []));
    a.push(item);
  }
  /** Ruft fn für alle Einträge in Zellen auf, die den Kreis (x, y, r) berühren. */
  near(x: number, y: number, r: number, fn: (item: T) => void) {
    const c = this.cell;
    const i0 = Math.floor((x - r) / c);
    const i1 = Math.floor((x + r) / c);
    const j0 = Math.floor((y - r) / c);
    const j1 = Math.floor((y + r) / c);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const a = this.cells.get(this.key(i, j));
        if (a) for (const it of a) fn(it);
      }
    }
  }
  remove(x: number, y: number, item: T) {
    const a = this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(y / this.cell)));
    if (!a) return;
    const i = a.indexOf(item);
    if (i >= 0) a.splice(i, 1);
  }
}

/* ------------------------------------------------------------------ */
/* Kurven                                                              */
/* ------------------------------------------------------------------ */

/**
 * Interpolierende Kurve durch alle Punkte als kubische Bézierstücke
 * (Catmull-Rom, Spannung 1/6). Die Tangente ist an inneren Punkten stetig.
 * Kontrollpunkte werden auf ein Drittel der jeweiligen Sehnenlänge begrenzt,
 * damit bei engen Radien keine Schleifen entstehen.
 * Ergebnis: x0,y0, dann je Stück c1x,c1y,c2x,c2y,x,y.
 */
export function catmullBezier(pts: V[], startTangent?: V, endTangent?: V): number[] {
  const n = pts.length;
  if (n === 0) return [];
  const out = [pts[0].x, pts[0].y];
  if (n === 1) return out;
  const tan = (i: number): V => {
    if (i === 0) {
      if (startTangent) return startTangent;
      return { x: pts[1].x - pts[0].x, y: pts[1].y - pts[0].y };
    }
    if (i === n - 1) {
      if (endTangent) return endTangent;
      return { x: pts[n - 1].x - pts[n - 2].x, y: pts[n - 1].y - pts[n - 2].y };
    }
    return { x: (pts[i + 1].x - pts[i - 1].x) / 2, y: (pts[i + 1].y - pts[i - 1].y) / 2 };
  };
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const lim = (t: V) => {
      const tl = Math.hypot(t.x, t.y) / 3;
      const k = tl > L / 3 && tl > 0 ? L / 3 / tl : 1;
      return { x: (t.x / 3) * k, y: (t.y / 3) * k };
    };
    const t0 = lim(tan(i));
    const t1 = lim(tan(i + 1));
    out.push(a.x + t0.x, a.y + t0.y, b.x - t1.x, b.y - t1.y, b.x, b.y);
  }
  return out;
}

/** Punkt auf einem Bézierstück. */
export function bez(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/** Tastet eine Bézierkette ab. Liefert Punkte und für jeden Punkt den Index des Stücks und t. */
export function sampleBezier(b: number[], perSegment: number): { pts: V[]; seg: number[] } {
  const pts: V[] = [{ x: b[0], y: b[1] }];
  const seg: number[] = [0];
  const n = (b.length - 2) / 6;
  for (let s = 0; s < n; s++) {
    const o = 2 + s * 6;
    const x0 = b[o - 2], y0 = b[o - 1];
    for (let k = 1; k <= perSegment; k++) {
      const t = k / perSegment;
      pts.push({ x: bez(x0, b[o], b[o + 2], b[o + 4], t), y: bez(y0, b[o + 1], b[o + 3], b[o + 5], t) });
      seg.push(s);
    }
  }
  return { pts, seg };
}

/** Abtastung einer Bézierkette in nahezu gleichen Bogenlängen (Schrittweite step). */
export function sampleBezierEven(b: number[], step: number): V[] {
  const dense = sampleBezier(b, 24).pts;
  const out: V[] = [dense[0]];
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const c = dense[i];
    let segL = Math.hypot(c.x - a.x, c.y - a.y);
    let ax = a.x, ay = a.y;
    while (acc + segL >= step) {
      const t = (step - acc) / segL;
      ax = ax + (c.x - ax) * t;
      ay = ay + (c.y - ay) * t;
      out.push({ x: ax, y: ay });
      segL = Math.hypot(c.x - ax, c.y - ay);
      acc = 0;
    }
    acc += segL;
  }
  const last = dense[dense.length - 1];
  const o = out[out.length - 1];
  if (Math.hypot(last.x - o.x, last.y - o.y) > step * 0.25) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

/** Schnitt der Geraden durch (px, py) mit Richtung (dx, dy) mit einem Kreis. Analytisch. null, wenn kein Schnitt. */
export function lineCircleClip(px: number, py: number, dx: number, dy: number, cx: number, cy: number, r: number): [number, number, number, number] | null {
  const L = Math.hypot(dx, dy);
  const ux = dx / L;
  const uy = dy / L;
  const fx = px - cx;
  const fy = py - cy;
  const b = fx * ux + fy * uy;
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - c;
  if (disc <= 0) return null;
  const s = Math.sqrt(disc);
  const t0 = -b - s;
  const t1 = -b + s;
  return [px + ux * t0, py + uy * t0, px + ux * t1, py + uy * t1];
}

/* ------------------------------------------------------------------ */
/* Poisson-Disk-Sampling (Bridson), deterministisch                    */
/* ------------------------------------------------------------------ */

export interface PoissonOpts {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Mindestabstand am Ort (darf variieren, nie kleiner als rMin) */
  radius: (x: number, y: number) => number;
  rMin: number;
  /** Zulässige Region */
  inside: (x: number, y: number) => boolean;
  /** Optional anisotrop: lokale Vorzugsrichtung und Streckung (> 1 = längere Abstände entlang der Richtung) */
  aniso?: (x: number, y: number) => { tx: number; ty: number; k: number };
  rng: Rng;
  /** Startpunkte (werden zuerst gesetzt, falls zulässig) */
  seeds?: V[];
  tries?: number;
  limit?: number;
}

export function poisson(o: PoissonOpts): V[] {
  const tries = o.tries ?? 18;
  const grid = new Grid<number>(o.rMin);
  const pts: V[] = [];
  const active: number[] = [];
  const metric = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    if (!o.aniso) return Math.hypot(dx, dy);
    const a = o.aniso((ax + bx) / 2, (ay + by) / 2);
    const along = dx * a.tx + dy * a.ty;
    const across = -dx * a.ty + dy * a.tx;
    return Math.hypot(along / a.k, across);
  };
  const maxK = o.aniso ? 3 : 1;
  const ok = (x: number, y: number) => {
    if (x < o.x0 || x > o.x1 || y < o.y0 || y > o.y1 || !o.inside(x, y)) return false;
    const r = o.radius(x, y);
    let good = true;
    grid.near(x, y, r * maxK, (j) => {
      if (!good) return;
      const q = pts[j];
      const rq = Math.min(r, o.radius(q.x, q.y));
      if (metric(x, y, q.x, q.y) < rq) good = false;
    });
    return good;
  };
  const add = (x: number, y: number) => {
    grid.add(x, y, pts.length);
    active.push(pts.length);
    pts.push({ x, y });
  };
  for (const s of o.seeds ?? []) if (ok(s.x, s.y)) add(s.x, s.y);
  if (!pts.length) {
    // deterministische Suche nach einem ersten zulässigen Punkt
    for (let i = 0; i < 4000 && !pts.length; i++) {
      const x = o.x0 + (o.x1 - o.x0) * o.rng();
      const y = o.y0 + (o.y1 - o.y0) * o.rng();
      if (ok(x, y)) add(x, y);
    }
  }
  const limit = o.limit ?? 50000;
  const grow = () => {
    while (active.length && pts.length < limit) {
      const ai = Math.floor(o.rng() * active.length);
      const p = pts[active[ai]];
      const r = o.radius(p.x, p.y);
      const an = o.aniso?.(p.x, p.y);
      let found = false;
      for (let t = 0; t < tries; t++) {
        const ang = o.rng() * Math.PI * 2;
        const rr = r * (1 + o.rng());
        let dx = Math.cos(ang) * rr;
        let dy = Math.sin(ang) * rr;
        if (an) {
          // gestreckter Versatz, in die lokale Vorzugsrichtung gedreht
          const ux = Math.cos(ang) * rr * an.k;
          const uy = Math.sin(ang) * rr;
          dx = ux * an.tx - uy * an.ty;
          dy = ux * an.ty + uy * an.tx;
        }
        const x = p.x + dx;
        const y = p.y + dy;
        if (ok(x, y)) {
          add(x, y);
          found = true;
          break;
        }
      }
      if (!found) active.splice(ai, 1);
    }
  };
  grow();
  // Getrennte Teilflächen (z. B. jenseits der Bahn): über ein grobes Raster neu ansetzen
  const step = o.rMin * 6;
  for (let gy = o.y0 + step / 2; gy < o.y1 && pts.length < limit; gy += step) {
    for (let gx = o.x0 + step / 2; gx < o.x1 && pts.length < limit; gx += step) {
      const x = gx + (o.rng() - 0.5) * step * 0.5;
      const y = gy + (o.rng() - 0.5) * step * 0.5;
      if (ok(x, y)) {
        add(x, y);
        grow();
      }
    }
  }
  return pts;
}

/* ------------------------------------------------------------------ */
/* Delaunay-Triangulierung (Bowyer–Watson)                             */
/* ------------------------------------------------------------------ */

/**
 * Liefert die Kanten der Delaunay-Triangulierung als Indexpaare [i, j] mit i < j.
 * Einfache inkrementelle Variante mit Superdreieck; für einige tausend Punkte ausreichend.
 */
export function delaunayEdges(pts: V[]): [number, number][] {
  const n = pts.length;
  if (n < 2) return [];
  if (n === 2) return [[0, 1]];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  const d = Math.max(maxX - minX, maxY - minY) * 20 + 1;
  const mx = (minX + maxX) / 2;
  const my = (minY + maxY) / 2;
  const P: V[] = [...pts, { x: mx - d, y: my - d }, { x: mx + d, y: my - d }, { x: mx, y: my + d }];
  type Tri = { a: number; b: number; c: number; cx: number; cy: number; r2: number; alive: boolean };
  const make = (a: number, b: number, c: number): Tri => {
    const A = P[a], B = P[b], C = P[c];
    const D = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
    const a2 = A.x * A.x + A.y * A.y, b2 = B.x * B.x + B.y * B.y, c2 = C.x * C.x + C.y * C.y;
    const cx = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / D;
    const cy = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / D;
    return { a, b, c, cx, cy, r2: (A.x - cx) ** 2 + (A.y - cy) ** 2, alive: true };
  };
  let tris: Tri[] = [make(n, n + 1, n + 2)];
  // Punkte nach x sortiert einfügen: Dreiecke mit Umkreis links der Front können früh ausscheiden
  const order = pts.map((_, i) => i).sort((i, j) => pts[i].x - pts[j].x || pts[i].y - pts[j].y);
  const done: Tri[] = [];
  for (const i of order) {
    const p = P[i];
    const edges = new Map<string, [number, number]>();
    const keep: Tri[] = [];
    for (const t of tris) {
      if (t.cx + Math.sqrt(t.r2) < p.x) {
        done.push(t);
        continue;
      }
      const dd = (p.x - t.cx) ** 2 + (p.y - t.cy) ** 2;
      if (dd < t.r2) {
        for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as [number, number][]) {
          const k = u < v ? `${u},${v}` : `${v},${u}`;
          if (edges.has(k)) edges.delete(k);
          else edges.set(k, [u, v]);
        }
      } else keep.push(t);
    }
    for (const [u, v] of edges.values()) keep.push(make(u, v, i));
    tris = keep;
  }
  const all = [...done, ...tris];
  const set = new Set<string>();
  const out: [number, number][] = [];
  for (const t of all) {
    for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as [number, number][]) {
      if (u >= n || v >= n) continue;
      const a = Math.min(u, v), b = Math.max(u, v);
      const k = `${a},${b}`;
      if (!set.has(k)) {
        set.add(k);
        out.push([a, b]);
      }
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}
