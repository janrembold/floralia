/**
 * B · Sonnenstand – phyllotaktische Ordnung.
 *
 * Kreisgruppen im goldenen Winkel π·(3 − √5) um ein verschobenes, leeres
 * Zentrum; Radius ∝ √(Index / N_MAX) mit fester Kandidatenzahl N_MAX, damit
 * Positionen beim Ändern der Dichte stabil bleiben. Die Kandidaten sind auf
 * eine unvollständige Ringzone beschränkt (zwei niederfrequente Wellen), die
 * als ungleich breite Sichel mit klarer Öffnung und breiterem Schwerpunkt
 * erscheint. Kein Stamm. Kurze Spiralzüge verbinden Nachbarn entlang der
 * Parastichien; erlaubt sind nur Delaunay-Kanten, deren Indexdifferenz eine
 * Fibonacci-Zahl ist, die kurz sind und weder das Zentrum noch die Bahn queren.
 */

import { GEOMETRY_MARGIN, makeSaum, rankThresholds, toNorm, toPx, type BgItem, type Composition, type GroupSeed, type Link } from './compose';
import { catmullBezier, delaunayEdges, type V } from './geom';
import type { Settings } from './params';
import { bahnWidth, buildPath } from './path';
import { keyed, noise1, smoothstep, soft } from './random';

export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const N_MAX = 2600;
const FIB = new Set([5, 8, 13, 21, 34, 55, 89, 144, 233]);

const angDiff = (a: number, b: number) => {
  let d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
};

export function composeSonne(s: Settings, W: number, H: number): Composition {
  const k = keyed(s.seed, 'sonne');
  const p = s.params;
  const short = Math.min(W, H);
  const M = GEOMETRY_MARGIN;
  const r = k.stream('ring', 'form', 'basis');

  const C: V = s.center ? toPx(s.center, W, H) : { x: W * (0.42 + 0.06 * soft(r)), y: H * (0.47 + 0.05 * soft(r)) };
  const Rin0 = short * (0.17 + 0.03 * r());
  const Tmax = short * (0.25 + 0.04 * r());
  const Tmin = short * 0.035;

  /* ---------- Öffnung: aus der Bahn oder aus dem Seed ---------- */
  const toFrame = (d: V) => {
    let t = Infinity;
    if (d.x > 1e-9) t = Math.min(t, (W - C.x) / d.x);
    if (d.x < -1e-9) t = Math.min(t, -C.x / d.x);
    if (d.y > 1e-9) t = Math.min(t, (H - C.y) / d.y);
    if (d.y < -1e-9) t = Math.min(t, -C.y / d.y);
    return t;
  };
  // Seed-Vorschlag: Richtung mit dem meisten Raum, leicht gedreht
  let autoOpen = 0;
  {
    let best = -1;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const t = toFrame({ x: Math.cos(a), y: Math.sin(a) });
      if (t > best) { best = t; autoOpen = a; }
    }
    autoOpen += soft(r) * 1.3;
  }
  const dOpen = { x: Math.cos(autoOpen), y: Math.sin(autoOpen) };
  const perp = { x: -dOpen.y, y: dOpen.x };
  const tEdge = toFrame(dOpen);
  const autoPath: V[] = [
    { x: C.x + dOpen.x * (tEdge - 8), y: C.y + dOpen.y * (tEdge - 8) },
    { x: C.x + dOpen.x * (Rin0 + Tmax * 0.55) + perp.x * short * 0.03 * soft(r), y: C.y + dOpen.y * (Rin0 + Tmax * 0.55) + perp.y * short * 0.03 * soft(r) },
    { x: C.x + dOpen.x * Rin0 * 0.3 + perp.x * Rin0 * 0.15, y: C.y + dOpen.y * Rin0 * 0.3 + perp.y * Rin0 * 0.15 },
  ];
  const pathPts = s.path ? s.path.map((q) => toPx(q, W, H)) : autoPath;
  const bw = bahnWidth((p.pathWidth / 100) * short, k);
  const path = buildPath(pathPts, { W, H, margin: M, halfWidth: (q) => bw(q) });

  let thetaOpen = autoOpen;
  if (s.path) {
    let best = Infinity;
    const mid = Rin0 + Tmax * 0.5;
    for (const q of path.samples) {
      const d = Math.abs(Math.hypot(q.x - C.x, q.y - C.y) - mid);
      if (d < best) { best = d; thetaOpen = Math.atan2(q.y - C.y, q.x - C.x); }
    }
    if (best > short * 0.3) thetaOpen = autoOpen;
  }

  /* ---------- Ringzone mit zwei Wellen, Sichel, Schwerpunkt ---------- */
  const irr = 0.4 + 1.2 * (p.irregularity / 100);
  const a2 = (0.06 + 0.06 * r()) * irr;
  const a3 = (0.04 + 0.05 * r()) * irr;
  const ph2 = r() * Math.PI * 2;
  const ph3 = r() * Math.PI * 2;
  const ph2b = r() * Math.PI * 2;
  const emphasisAuto = thetaOpen + Math.PI + soft(r) * 0.6;
  const thetaHeavy = s.emphasis ? Math.atan2(toPx(s.emphasis, W, H).y - C.y, toPx(s.emphasis, W, H).x - C.x) : emphasisAuto;
  const half = ((p.opening / 2) * Math.PI) / 180;
  const rIn = (t: number) => Rin0 * (1 + a2 * Math.cos(2 * t + ph2) + a3 * Math.cos(3 * t + ph3));
  const heavy = (t: number) => 0.5 + 0.5 * Math.cos(angDiff(t, thetaHeavy));
  const thick = (t: number) => {
    const a = angDiff(t, thetaOpen);
    const e = smoothstep(half, half + 0.9, a);
    return (Tmin + (Tmax - Tmin) * heavy(t) ** 1.3) * (0.22 + 0.78 * e) * (1 + 0.5 * a2 * Math.cos(2 * t + ph2b));
  };
  const rOut = (t: number) => rIn(t) + thick(t);
  let Rmax = 0;
  for (let i = 0; i < 720; i++) Rmax = Math.max(Rmax, rOut((i / 720) * Math.PI * 2));
  Rmax *= 1.01;
  const d0 = Rmax * Math.sqrt(Math.PI / N_MAX);
  const theta0 = r() * Math.PI * 2;
  const emphasisPx: V = { x: C.x + Math.cos(thetaHeavy) * (Rin0 + Tmax * 0.5), y: C.y + Math.sin(thetaHeavy) * (Rin0 + Tmax * 0.5) };

  /* ---------- Kandidaten (Vogel-Modell) ---------- */
  interface Cand { i: number; x: number; y: number; rho: number; theta: number; band: number; heavy: number; clear: number }
  const cands: Cand[] = [];
  for (let i = 1; i <= N_MAX; i++) {
    const rho = Rmax * Math.sqrt((i - 0.5) / N_MAX);
    const theta = i * GOLDEN_ANGLE + theta0;
    const ri = rIn(theta);
    const ro = rOut(theta);
    if (rho < ri || rho > ro) continue;
    if (angDiff(theta, thetaOpen) < half) continue;
    const x = C.x + Math.cos(theta) * rho;
    const y = C.y + Math.sin(theta) * rho;
    if (x < -M || x > W + M || y < -M || y > H + M) continue;
    const clear = path.clearance(x, y);
    if (clear < 2) continue;
    cands.push({ i, x, y, rho, theta, band: (rho - ri) / Math.max(1e-6, ro - ri), heavy: heavy(theta), clear });
  }

  /* ---------- Klassen: Punkte, große leere Ringe, wenige satte Körper ---------- */
  const edge = p.edgeDensity / 100;
  const seeds: GroupSeed[] = [];
  for (const c of cands) {
    const u = k.unit('kandidat', c.i, 'klasse');
    const v = k.unit('kandidat', c.i, 'groesse');
    const edgeness = Math.min(c.band, 1 - c.band);
    const nearBahn = Math.exp(-c.clear / 25);
    const bodyP = (0.006 + 0.055 * c.heavy ** 3) * (edgeness > 0.2 ? 1 : 0.15);
    const ringRhythm = c.i % 13 === 0 || (c.i % 21 === 8 && c.band > 0.35);
    let recipe: GroupSeed['recipe'];
    let R: number;
    if (u < bodyP) {
      recipe = 'koerper';
      R = d0 * (0.55 + 0.5 * v) * (0.85 + 0.3 * c.heavy);
    } else if (ringRhythm && nearBahn < 0.5) {
      recipe = 'ring';
      R = d0 * (0.85 + 1.5 * v ** 1.4) * (0.8 + 0.5 * c.band);
    } else {
      recipe = 'punkt';
      // Randverdichtung: an den Rändern der Ringzone und an der Bahn kleinere Punkte
      R = d0 * (0.14 + 0.2 * v) * (1 - 0.45 * edge * Math.max(1 - edgeness * 4, nearBahn));
    }
    // Größe am Freiraum begrenzen (geometrisch, vor jeder Skalierung)
    R = Math.min(R, c.clear - 1);
    if (R < 0.6) continue;
    const id = `${recipe === 'punkt' ? 'p' : recipe === 'ring' ? 'r' : 'k'}${c.i}`;
    const actScore = 0.8 * k.unit('kandidat', c.i, 'aktiv') + 0.2 * (1 - c.heavy) - (recipe === 'koerper' ? 0.25 : 0);
    seeds.push({
      id, cx: c.x, cy: c.y, R, recipe, family: recipe === 'punkt' ? 'main' : 'companion',
      accentRank: (recipe === 'koerper' ? 0 : 1) + Math.hypot(c.x - emphasisPx.x, c.y - emphasisPx.y) / short,
      threshold: actScore, anchor: null, layer: 'gruppen',
      nFactor: recipe === 'punkt' ? (edge > 0 && (edgeness < 0.12 || nearBahn > 0.4) ? 1 + Math.round(2 * edge) : 1) : 1,
      gapFactor: 1,
    });
  }
  const th = rankThresholds(seeds, (g) => -g.threshold);
  for (const g of seeds) g.threshold = th.get(g.id)!;

  /* ---------- Verbindungslinien: kurze Spiralzüge ---------- */
  const pts = cands.map((c) => ({ x: c.x, y: c.y }));
  const edges = delaunayEdges(pts);
  const byFam = new Map<number, Map<number, number>>();
  for (const [a, b] of edges) {
    const ca = cands[a], cb = cands[b];
    const diff = Math.abs(ca.i - cb.i);
    if (!FIB.has(diff)) continue;
    const L = Math.hypot(ca.x - cb.x, ca.y - cb.y);
    if (L > d0 * 1.75) continue;
    if (!path.segmentClear(ca.x, ca.y, cb.x, cb.y, 1.5)) continue;
    const lo = ca.i < cb.i ? ca : cb;
    const hi = ca.i < cb.i ? cb : ca;
    if (!byFam.has(diff)) byFam.set(diff, new Map());
    byFam.get(diff)!.set(lo.i, hi.i);
  }
  // die zwei häufigsten Familien
  const fams = [...byFam.entries()].sort((a, b) => b[1].size - a[1].size || a[0] - b[0]).slice(0, 2);
  const posOf = new Map(cands.map((c) => [c.i, c]));
  const links: Link[] = [];
  for (const [F, next] of fams) {
    const hasPrev = new Set(next.values());
    const startsF = [...next.keys()].filter((i) => !hasPrev.has(i)).sort((a, b) => a - b);
    for (const st of startsF) {
      const chain = [st];
      let cur = st;
      while (next.has(cur)) {
        cur = next.get(cur)!;
        chain.push(cur);
      }
      // in kurze Züge teilen
      let o = 0;
      while (o < chain.length - 1) {
        const len = 2 + Math.floor(k.unit('zug', `${F}-${chain[o]}`, 'laenge') * 4);
        const part = chain.slice(o, o + len + 1);
        if (part.length >= 3) {
          const pp = part.map((i) => posOf.get(i)!);
          const midC = pp[Math.floor(pp.length / 2)];
          links.push({ id: `zug-${F}-${part[0]}`, pts: pp.map((q) => ({ x: q.x, y: q.y })), threshold: 0.75 * k.unit('zug', `${F}-${part[0]}`, 'prio') + 0.25 * (1 - midC.heavy) });
        }
        o += len + (k.unit('zug', `${F}-${chain[o]}`, 'pause') < 0.5 ? 1 : 2);
      }
    }
  }
  const lth = rankThresholds(links, (l) => -l.threshold);
  for (const l of links) l.threshold = lth.get(l.id)!;

  /* ---------- Saum an der Bahn, wo sie die Ringzone quert ---------- */
  seeds.push(...makeSaum(path, k, edge, W, H, (x, y) => {
    const rho = Math.hypot(x - C.x, y - C.y);
    const t = Math.atan2(y - C.y, x - C.x);
    return rho > rIn(t) - 12 && rho < rOut(t) + 30;
  }));

  /* ---------- Hintergrund: Umlaufbahnen, eine davon punktiert ---------- */
  const background: BgItem[] = [];
  const gapN = noise1(k, 'bahnen', 0.9);
  const orbits = [Rmax * 1.07, Rmax * 1.19, Rmax * 1.36, Rmax * 1.58, Rin0 * 0.86];
  orbits.forEach((R0, j) => {
    const dotted = j === 1;
    const ecc = 0.04 * soft(r);
    let run: V[] = [];
    let part = 0;
    const flush = () => {
      if (!dotted && run.length >= 4) background.push({ id: `bahn${j}-${part}`, kind: 'curve', data: catmullBezier(run), weight: j === 4 ? 0.55 : 1 - j * 0.15 });
      run = [];
      part++;
    };
    const steps = Math.ceil((2 * Math.PI * R0) / (dotted ? 8 : 6));
    for (let q = 0; q <= steps; q++) {
      const t = thetaOpen + half + 0.15 + (q / steps) * (Math.PI * 2 - 2 * half - 0.3);
      const R = R0 * (1 + ecc * Math.cos(t - thetaHeavy));
      const x = C.x + Math.cos(t) * R;
      const y = C.y + Math.sin(t) * R;
      const ok = x > -M && x < W + M && y > -M && y < H + M && path.clearance(x, y) > 4 && gapN(t * 3 + j * 5) > -0.6;
      if (!ok) { flush(); continue; }
      if (dotted) background.push({ id: `bahn${j}-p${q}`, kind: 'dot', data: [x, y, 0.9], weight: 0.9 });
      else run.push({ x, y });
    }
    flush();
  });

  return {
    W, H, path, skeletons: [], links, seeds, background,
    anchors: { path: pathPts.map((q) => toNorm(q, W, H)), starts: [], startsB: [], center: toNorm(C, W, H), emphasis: toNorm(emphasisPx, W, H) },
    pathOffset: { x: 0, y: 0 },
    notes: [],
  };
}


