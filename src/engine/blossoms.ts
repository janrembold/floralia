import { clamp, soft, stream, unit } from './random';
import { cumulative, pointAt, type Branch } from './skeleton';
import { fieldExclusion, fieldWeight, type Field } from './composition';

/**
 * Blütenkandidaten, Prioritäten und Blütengeometrie aus Kreisen.
 *
 * Kandidaten entstehen an Astenden, kurzen Seitentrieben und einzelnen
 * Knoten. Ihre Priorität wird einmalig vor dem Mengenregler bestimmt
 * (Kronengewicht, Nähe zum Astende, lokale Belegung, Größe) und stabil mit
 * der ID als letztem Kriterium sortiert. Der Regler aktiviert anschließend
 * nur eine Teilmenge – nichts wird neu gewürfelt.
 */

export interface Candidate {
  id: string;
  branch: string;
  gen: number;
  kind: 'spitze' | 'knoten' | 'seite';
  x: number;
  y: number;
  /** bevorzugte Richtung der Gruppe */
  theta: number;
  /** nominaler Radius bei voller Größenstreuung und 100 % Größe */
  rNom: number;
  family: number;
  tone: number;
  /** Aktivierungsschwelle in (0, 1]; > 1 = in der Ruhezone gesperrt */
  threshold: number;
}

/** Schiefe, begrenzte Radiusverteilung: viele kleine, einige mittlere, wenige große Blüten. */
function nominalRadius(u: number, v: number, kind: Candidate['kind'], crown: number): number {
  // Spitzen in schweren Kronenbereichen tendieren zu größeren Gruppen
  let x = u;
  if (kind === 'spitze') x = 1 - (1 - u) ** (1.25 + 0.6 * crown);
  if (kind === 'seite') x = u * 0.7;
  if (x < 0.5) return 3 + 11 * (x / 0.5) ** 1.1 * (0.8 + 0.2 * v);
  if (x < 0.88) return 15 + 35 * ((x - 0.5) / 0.38) ** 0.9;
  return 55 + 75 * ((x - 0.88) / 0.12) ** 1.5;
}

const KIND_TAG = { spitze: 't', knoten: 'n', seite: 'z' } as const;

export function buildCandidates(seed: number, key: string, branches: Branch[], field: Field, margin: number): Candidate[] {
  const cands: Candidate[] = [];
  const W = field.width;
  const H = field.height;
  for (const b of branches) {
    if (b.gen === 0) continue;
    const r = stream(seed, key, 'kandidaten', b.id);
    const cum = cumulative(b.pts);
    const tipLen = cum[b.tipIndex];
    const push = (kind: Candidate['kind'], k: number, x: number, y: number, theta: number) => {
      if (x < -margin || x > W + margin || y < -margin || y > H + margin) return;
      const id = `${b.id}-${KIND_TAG[kind]}${k}`;
      const crown = clamp(fieldWeight(field, x, y), 0, 1);
      const rNom = nominalRadius(unit(seed, key, 'groesse', id), unit(seed, key, 'groesse2', id), kind, crown);
      const fu = unit(seed, key, 'familie', id);
      const family = fu < 0.07 ? 2 : b.family;
      // Große Gruppen hell, kleine tief gesättigt
      const sizeT = clamp(Math.log(rNom / 3) / Math.log(130 / 3), 0, 1);
      const tone = clamp(b.tone + (sizeT - 0.45) * 4.5 + soft(stream(seed, key, 'ton', id)) * 1.1, 0.5, 9.5);
      cands.push({ id, branch: b.id, gen: b.gen, kind, x, y, theta, rNom, family, tone, threshold: 2 });
    };
    // Spitze (ursprüngliches Astende, ohne feine Endsegmente)
    const tip = pointAt(b, cum, tipLen);
    if (b.children.length === 0 || r() < 0.35) push('spitze', 0, tip.x, tip.y, tip.angle);
    // Knoten
    for (let i = 1; i < b.tipIndex; i++) {
      if (r() < 0.3 + 0.1 * Math.min(b.gen, 4)) {
        const s = cum[i];
        const p = pointAt(b, cum, s);
        push('knoten', i, p.x, p.y, p.angle + soft(r) * 1.2);
      }
    }
    // kurze Seitentriebe mit kleinen Begleitblüten
    const sides = Math.floor(r() * (1.5 + b.gen * 0.6));
    for (let k = 0; k < sides; k++) {
      const s = tipLen * (0.3 + 0.68 * r());
      const p = pointAt(b, cum, s);
      const sideSign = r() < 0.5 ? -1 : 1;
      const off = 5 + 12 * r();
      const a = p.angle + sideSign * (0.9 + 0.6 * r());
      push('seite', k, p.x + Math.cos(a) * off, p.y + Math.sin(a) * off, a);
    }
  }

  // Grundbewertung: Kronengewicht, Nähe zum Astende, Generation, kleiner stabiler Zufall
  const kindF = { spitze: 1, knoten: 0.72, seite: 0.6 } as const;
  const base = cands.map((c) => {
    const w = fieldWeight(field, c.x, c.y);
    return w * kindF[c.kind] * (0.8 + 0.05 * Math.min(c.gen, 4)) + 0.18 * unit(seed, key, 'prio', c.id);
  });
  const order = cands.map((_, i) => i).sort((a, b) => base[b] - base[a] || (cands[a].id < cands[b].id ? -1 : 1));

  // Lokale Belegung: große Gruppen verdrängen große stärker als kleine Begleitblüten
  const cell = 40;
  const gc = Math.ceil((W + 2 * margin) / cell) + 1;
  const gr = Math.ceil((H + 2 * margin) / cell) + 1;
  const occ = new Float32Array(gc * gr);
  const score = new Float64Array(cands.length);
  for (const i of order) {
    const c = cands[i];
    const gx = Math.floor((c.x + margin) / cell);
    const gy = Math.floor((c.y + margin) / cell);
    const big = clamp(c.rNom / 60, 0.15, 1.6);
    let o = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const xx = gx + dx;
        const yy = gy + dy;
        if (xx >= 0 && yy >= 0 && xx < gc && yy < gr) o += occ[yy * gc + xx] * (dx === 0 && dy === 0 ? 1 : 0.4);
      }
    }
    score[i] = base[i] - 0.16 * o * big;
    const add = (c.rNom / 40) ** 2;
    if (gx >= 0 && gy >= 0 && gx < gc && gy < gr) occ[gy * gc + gx] += add;
  }
  const ranked = cands.map((_, i) => i).sort((a, b) => score[b] - score[a] || (cands[a].id < cands[b].id ? -1 : 1));
  const n = ranked.length;
  ranked.forEach((i, rank) => {
    const c = cands[i];
    const ex = fieldExclusion(field, c.x, c.y);
    // Ruhezonen bleiben auch bei sehr hoher Dichte lesbar: dort gesperrte Kandidaten
    const locked = ex > 0.55 && unit(seed, key, 'ruhe', c.id) < 0.92;
    c.threshold = (rank + 1) / (n + 1) + (locked ? 1 : 0);
  });
  return cands;
}

/* ------------------------------------------------------------------ */
/* Blütengeometrie                                                     */
/* ------------------------------------------------------------------ */

export interface BloomCircle {
  id: string;
  /** Versatz relativ zum Blütenanker, ungeskaliert */
  dx: number;
  dy: number;
  r: number;
  level: number;
  /** Farbmerkmale (geometrieunabhängig aufgelöst) */
  toneOffset: number;
  fillU: number;
  strokeU: number;
  ringU: number;
  widthU: number;
  hollowU: number;
  core: boolean;
}

export interface BloomShape {
  circles: BloomCircle[];
  /** Gruppenmerkmal: lockere oder dichte Gruppe */
  loose: boolean;
  /** Anteil der Kontur-Familie (für reine Konturgruppen) */
  hollowBias: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Hauptgruppe aus n Kreisen mit spiralig versetzten Zentren abnehmender Größe;
 * rekursiv an 1–3 versetzten Zentren mit 15–46 % des Elternradius.
 */
export function bloomShape(seed: number, key: string, id: string, R: number, theta0: number, nTarget: number, nesting: number, minR: number): BloomShape {
  const g = stream(seed, key, 'bluete', id);
  const loose = g() < 0.45;
  const hollowBias = g();
  const circles: BloomCircle[] = [];
  const build = (path: string, ox: number, oy: number, Rl: number, th0: number, n: number, level: number) => {
    const r = stream(seed, key, 'gruppe', id, path);
    const spreadVar = loose ? 1.1 + 0.25 * r() : 0.72 + 0.18 * r();
    let theta = th0 + soft(r) * 0.5;
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      theta += GOLDEN + soft(r) * 0.35;
      const vd = 0.68 + 0.56 * r();
      const vr = 0.68 + 0.56 * r();
      const dist = Rl * (0.12 + 0.5 * (1 - t)) * vd * spreadVar;
      const rad = Rl * (0.07 + 0.51 * (1 - t) ** 1.2) * vr;
      circles.push({
        id: `${path}k${i}`,
        dx: ox + Math.cos(theta) * dist,
        dy: oy + Math.sin(theta) * dist,
        r: Math.max(0.3, rad),
        level,
        toneOffset: (t - 0.5) * 2.6 * (level % 2 ? -1 : 1) + soft(r) * 1.1,
        fillU: r(),
        strokeU: r(),
        ringU: r(),
        widthU: r(),
        hollowU: 0.55 * hollowBias + 0.45 * r(),
        core: i === n - 1 && r() < 0.22,
      });
    }
    if (level < nesting) {
      const subs = 1 + Math.floor(r() * 3);
      for (let j = 0; j < subs; j++) {
        const subR = Rl * (0.15 + 0.31 * r());
        if (subR < minR) continue;
        const a = th0 + j * 2.39996 + soft(r) * 0.8;
        const d = Rl * (0.2 + 0.55 * r());
        const sn = Math.max(3, Math.round(n * (0.45 + 0.3 * r())));
        build(`${path}s${j}`, ox + Math.cos(a) * d, oy + Math.sin(a) * d, subR, a + Math.PI * r(), sn, level + 1);
      }
    }
  };
  build('', 0, 0, R, theta0, nTarget, 0);
  return { circles, loose, hollowBias };
}

/** Obergrenze der Kreisanzahl einer Blüte – für die Budgetprüfung vor der Erzeugung. */
export function bloomUpperBound(n: number, nesting: number): number {
  let total = 0;
  let level = n;
  let groups = 1;
  for (let l = 0; l <= nesting; l++) {
    total += groups * Math.max(3, level);
    groups *= 3;
    level = Math.round(level * 0.75);
  }
  return total;
}
