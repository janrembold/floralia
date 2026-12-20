import { clamp, soft, stream, type Rng } from './random';
import type { Region } from './composition';

/**
 * Astgerüst: asymmetrisch rekursive Verzweigung mit korrelierter
 * Richtungsabweichung, Zielgebieten, hängenden Seitentrieben, Verjüngung
 * entlang der Bogenlänge und feinen Endsegmenten. Jeder Kindast beginnt exakt
 * auf einem interpolierten Punkt der Mittellinie seines Elternasts.
 *
 * Alle Zufallswerte eines Asts stammen aus einem Strom, der nur von Seed,
 * Ebene und Astpfad abhängt. Die Aktivierung (Astmenge) wird über feste
 * Schwellen entschieden und verändert keine Koordinaten.
 */

export class BudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BudgetError';
  }
}

export const MAX_BRANCHES = 12000;

export interface Branch {
  id: string;
  gen: number;
  parent?: string;
  /** Bogenlänge auf dem Elternast, an der dieser Ast ansetzt */
  attachS?: number;
  /** Mittellinie x0,y0,x1,y1,… */
  pts: number[];
  widths: number[];
  /** Index des ursprünglichen Astendes vor den feinen Endsegmenten */
  tipIndex: number;
  length: number;
  /** Aktiv, wenn threshold < Astmenge (0–1). Stamm: -1 (immer aktiv). */
  threshold: number;
  family: number;
  tone: number;
  hanging: boolean;
  children: string[];
}

export interface Root {
  id: string;
  gen: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  segments: [number, number];
  threshold: number;
  family: number;
}

export interface GrowOptions {
  seed: number;
  key: string;
  width: number;
  height: number;
  maxDepth: number;
  /** Abzweigwinkel in Grad */
  spread: number;
  irregularity: number;
  fineness: number;
  regions: Region[];
  hangingShare: number;
  attract: number;
  minLength: number;
  /** Anzahl Hauptäste am Stamm [min, max] */
  mainBranches: [number, number];
  mainLength: [number, number];
}

const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

export function cumulative(pts: number[]): number[] {
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2) {
    cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  }
  return cum;
}

/** Punkt, Richtung und Breite an Bogenlänge s durch lineare Interpolation. */
export function pointAt(b: Pick<Branch, 'pts' | 'widths'>, cum: number[], s: number) {
  const total = cum[cum.length - 1];
  s = clamp(s, 0, total);
  let k = 1;
  while (k < cum.length - 1 && cum[k] < s) k++;
  const seg = cum[k] - cum[k - 1] || 1;
  const t = clamp((s - cum[k - 1]) / seg, 0, 1);
  const x0 = b.pts[2 * (k - 1)];
  const y0 = b.pts[2 * (k - 1) + 1];
  const x1 = b.pts[2 * k];
  const y1 = b.pts[2 * k + 1];
  return {
    x: x0 + (x1 - x0) * t,
    y: y0 + (y1 - y0) * t,
    angle: Math.atan2(y1 - y0, x1 - x0),
    width: b.widths[k - 1] + (b.widths[k] - b.widths[k - 1]) * t,
    segment: k - 1,
  };
}

function pickFamily(r: Rng): number {
  const u = r();
  return u < 0.65 ? 0 : u < 0.9 ? 1 : 2;
}

export function growTree(opts: GrowOptions, roots: Root[]): Branch[] {
  const out: Branch[] = [];
  const spreadRad = (opts.spread * Math.PI) / 180;
  const irr = opts.irregularity;

  const nearestRegion = (x: number, y: number, angle: number): Region | null => {
    let best: Region | null = null;
    let bestScore = Infinity;
    for (const g of opts.regions) {
      const tx = g.u * opts.width;
      const ty = g.v * opts.height;
      const d = Math.abs(wrap(Math.atan2(ty - y, tx - x) - angle));
      const score = d / g.weight;
      if (score < bestScore) {
        bestScore = score;
        best = g;
      }
    }
    return bestScore < 1.4 ? best : null;
  };

  function grow(
    id: string, gen: number, x: number, y: number, angle: number, length: number, w0: number,
    segRange: [number, number], threshold: number, family: number, tone: number, hanging: boolean,
    parent?: string, attachS?: number,
  ): Branch {
    if (out.length >= MAX_BRANCHES) {
      throw new BudgetError(`Mehr als ${MAX_BRANCHES.toLocaleString('de-DE')} Äste. Bitte Verzweigungstiefe oder Spreizung verringern.`);
    }
    const r = stream(opts.seed, opts.key, 'ast', id);
    const n = segRange[0] + Math.floor(r() * (segRange[1] - segRange[0] + 1));
    const weights: number[] = [];
    for (let i = 0; i < n; i++) weights.push(0.75 + 0.5 * r());
    const wsum = weights.reduce((a, b) => a + b, 0);
    const target = gen === 0 ? null : nearestRegion(x, y, angle);
    const pts = [x, y];
    let theta = angle;
    let dev = 0;
    let cx = x;
    let cy = y;
    const trunkFactor = gen === 0 ? 0.55 : 1;
    for (let i = 0; i < n; i++) {
      const seg = (length * weights[i]) / wsum;
      dev = dev * 0.6 + soft(r) * (0.06 + irr * 0.55) * trunkFactor;
      if (target && !hanging) {
        const tx = target.u * opts.width;
        const ty = target.v * opts.height;
        const d = Math.hypot(tx - cx, ty - cy);
        const pull = opts.attract * clamp(d / (target.ru * opts.width + 1), 0.2, 1);
        theta += wrap(Math.atan2(ty - cy, tx - cx) - theta) * pull;
      }
      if (hanging) {
        theta += wrap(Math.PI / 2 - theta) * (0.26 + 0.14 * r());
      } else if (cy > opts.height * 0.55 && Math.sin(theta) > 0.1 && gen > 0) {
        theta -= Math.sign(Math.cos(theta) || 1) * 0.3;
      }
      theta += dev;
      cx += Math.cos(theta) * seg;
      cy += Math.sin(theta) * seg;
      pts.push(cx, cy);
    }
    const tipIndex = n;
    // Feine Endsegmente: zusätzliche kurze Richtungswechsel an dünnen Endzweigen
    const fr = stream(opts.seed, opts.key, 'fein', id);
    const finePossible = gen >= 2 && (gen >= opts.maxDepth || length * 0.5 < opts.minLength);
    const extra = finePossible ? Math.round(opts.fineness * (1.5 + 2.4 * fr())) : 0;
    let fineLen = 0;
    for (let i = 0; i < extra; i++) {
      theta += soft(fr) * 0.75;
      const seg = (2.5 + 4.5 * fr()) * (0.7 + 0.6 * opts.fineness);
      fineLen += seg;
      cx += Math.cos(theta) * seg;
      cy += Math.sin(theta) * seg;
      pts.push(cx, cy);
    }
    const cum = cumulative(pts);
    const total = cum[cum.length - 1];
    const taper = gen === 0 ? 0.45 : 0.38 + 0.36 * opts.fineness;
    const widths = cum.map((s, i) => {
      if (i <= tipIndex) return Math.max(0.24, w0 * (1 - taper * (s / length) ** 0.9));
      const tipW = Math.max(0.24, w0 * (1 - taper));
      const f = (s - length) / (fineLen || 1);
      return Math.max(0.16, tipW * (1 - 0.6 * f));
    });
    const branch: Branch = {
      id, gen, parent, attachS, pts, widths, tipIndex, length: total, threshold, family, tone, hanging, children: [],
    };
    out.push(branch);

    if (gen >= opts.maxDepth) return branch;
    // Kinder
    const cr = stream(opts.seed, opts.key, 'kinder', id);
    let count: number;
    if (gen === 0) count = opts.mainBranches[0] + Math.floor(cr() * (opts.mainBranches[1] - opts.mainBranches[0] + 1));
    else if (gen === 1) count = 3 + Math.floor(cr() * 2.2);
    else if (gen === 2) count = 2 + Math.floor(cr() * 2.2);
    else count = 1 + Math.floor(cr() * 2.6);
    let side = cr() < 0.5 ? 1 : -1;
    const specs: { s: number; continuation: boolean }[] = [];
    for (let k = 0; k < count; k++) {
      const continuation = k === 0;
      const s = continuation ? 0.96 + 0.04 * cr() : gen === 0 ? 0.34 + 0.6 * cr() : 0.28 + 0.62 * cr();
      specs.push({ s, continuation });
    }
    // Stabile Reihenfolge entlang des Asts (Index als letzter Vergleich)
    const order = specs.map((sp, k) => ({ ...sp, k })).sort((a, b) => a.s - b.s || a.k - b.k);
    for (const sp of order) {
      const k = sp.k;
      const childId = `${id}.${k}`;
      const kr = stream(opts.seed, opts.key, 'kind', childId);
      const at = pointAt(branch, cum, sp.s * length);
      let childAngle: number;
      let childLen: number;
      let childHanging = hanging && kr() < 0.6;
      if (gen === 0 && sp.continuation) {
        // Stammspitze gabelt sich: leicht seitlich weiter, kein senkrechter Stummel
        childAngle = at.angle + side * spreadRad * (0.25 + 0.4 * kr());
        childLen = opts.height * (opts.mainLength[0] + (opts.mainLength[1] - opts.mainLength[0]) * kr());
      } else if (gen === 0) {
        childAngle = at.angle + side * spreadRad * (0.55 + 0.95 * kr());
        childLen = opts.height * (opts.mainLength[0] + (opts.mainLength[1] - opts.mainLength[0]) * kr());
      } else if (sp.continuation) {
        childAngle = at.angle - side * spreadRad * (0.12 + 0.33 * kr());
        childLen = length * (0.55 + 0.23 * kr());
      } else {
        childAngle = at.angle + side * spreadRad * (0.38 + 1.04 * kr());
        childLen = length * (0.35 + 0.35 * kr());
        if (!childHanging && gen >= 1 && kr() < opts.hangingShare * (gen === 1 ? 0.5 : 1)) childHanging = true;
      }
      side = kr() < 0.82 ? -side : side;
      if (childLen < opts.minLength) continue;
      const base = kr();
      let thr: number;
      if (gen === 0) thr = sp.continuation ? 0 : base * 0.28;
      else if (gen === 1) thr = (sp.continuation ? 0.02 : 0.06) + base * (sp.continuation ? 0.4 : 0.62);
      else if (gen === 2) thr = 0.1 + base * (sp.continuation ? 0.6 : 0.82);
      else thr = 0.2 + base * 0.79;
      thr = Math.max(threshold + 0.001, Math.min(0.999, thr));
      const fam = gen === 0 ? pickFamily(kr) : kr() < 0.85 ? family : family === 0 ? 1 : 0;
      const childTone = clamp(tone + soft(kr) * 0.9, 1, 9);
      const cw = Math.min(at.width * 0.92, at.width * (gen === 0 ? 0.62 + 0.22 * kr() : 0.58 + 0.24 * kr()));
      grow(childId, gen + 1, at.x, at.y, childAngle, childLen, cw, [4, 8], thr, fam, childTone, childHanging, id, sp.s * length);
      branch.children.push(childId);
    }
    return branch;
  }

  for (const root of roots) {
    const rr = stream(opts.seed, opts.key, 'wurzel', root.id);
    grow(root.id, root.gen, root.x, root.y, root.angle, root.length, root.width, root.segments, root.threshold, root.family, 4 + rr() * 2, false);
  }
  return out;
}

/** Aktivierung: Ast aktiv, wenn Schwelle unter Astmenge liegt und der Elternast aktiv ist. */
export function activeSet(branches: Branch[], amount: number): Set<string> {
  const active = new Set<string>();
  for (const b of branches) {
    if (b.threshold < amount && (!b.parent || active.has(b.parent))) active.add(b.id);
  }
  return active;
}

/**
 * Verjüngte Silhouette als geschlossenes Polygon: beidseitige Normalen
 * entlang der Mittellinie plus runde Kappen an Basis und Spitze.
 */
export function branchOutline(pts: number[], widths: number[]): number[] {
  const n = pts.length / 2;
  const left: number[] = [];
  const right: number[] = [];
  const normals: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    let dx = 0;
    let dy = 0;
    if (i > 0) {
      const l = Math.hypot(pts[2 * i] - pts[2 * i0], pts[2 * i + 1] - pts[2 * i0 + 1]) || 1;
      dx += (pts[2 * i] - pts[2 * i0]) / l;
      dy += (pts[2 * i + 1] - pts[2 * i0 + 1]) / l;
    }
    if (i < n - 1) {
      const l = Math.hypot(pts[2 * i1] - pts[2 * i], pts[2 * i1 + 1] - pts[2 * i + 1]) || 1;
      dx += (pts[2 * i1] - pts[2 * i]) / l;
      dy += (pts[2 * i1 + 1] - pts[2 * i + 1]) / l;
    }
    const l = Math.hypot(dx, dy) || 1;
    normals.push([-dy / l, dx / l]);
  }
  for (let i = 0; i < n; i++) {
    const h = widths[i] / 2;
    left.push(pts[2 * i] + normals[i][0] * h, pts[2 * i + 1] + normals[i][1] * h);
    right.push(pts[2 * i] - normals[i][0] * h, pts[2 * i + 1] - normals[i][1] * h);
  }
  const cap = (cx: number, cy: number, nx: number, ny: number, h: number, steps: number) => {
    // Halbkreis von +n nach -n über die Richtung (ny, -nx) bzw. umgekehrt
    const res: number[] = [];
    const a0 = Math.atan2(ny, nx);
    for (let k = 1; k < steps; k++) {
      const a = a0 - (Math.PI * k) / steps;
      res.push(cx + Math.cos(a) * h, cy + Math.sin(a) * h);
    }
    return res;
  };
  const poly: number[] = [];
  for (let i = 0; i < left.length; i++) poly.push(left[i]);
  // Spitze: von links (+n) nach rechts (-n) um die Vorwärtsrichtung
  const tipN = normals[n - 1];
  poly.push(...cap(pts[2 * n - 2], pts[2 * n - 1], tipN[0], tipN[1], widths[n - 1] / 2, 6));
  for (let i = n - 1; i >= 0; i--) poly.push(right[2 * i], right[2 * i + 1]);
  // Basis: von rechts (-n) nach links (+n) um die Rückwärtsrichtung
  const baseN = normals[0];
  poly.push(...cap(pts[0], pts[1], -baseN[0], -baseN[1], widths[0] / 2, 6));
  return poly;
}
