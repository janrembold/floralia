/**
 * C · Begegnung – zwei eigenständige Wachstumsfelder.
 *
 * Zwei verschiedene Pflanzen wachsen von gegenüberliegenden Kanten
 * aufeinander zu; ein schmaler, geschwungener Zwischenraum (die freie Bahn)
 * hält sie auseinander. Feld A (eigener Seed) ist fein und dicht, Feld B
 * (zweiter Seed) ruhig und großzügig. Jede Seite hat eigene Startpunkte,
 * Zielregionen, Richtungsfelder, Verzweigungsgrade und Blütengrößen.
 * Entlang der Bahn werden einander zugewandte Endpunktpaare angelegt und mit
 * ähnlichen Radien und gemeinsamem Akzentton verbunden – ohne Spiegelung.
 */

import { grow, GEOMETRY_MARGIN, makeSaum, NodeIndex, rankThresholds, toNorm, toPx, type BgItem, type Composition, type GroupSeed, type Skeleton } from './compose';
import type { Start } from './colonize';
import { catmullBezier, poisson, type V } from './geom';
import type { Settings } from './params';
import { bahnWidth, buildPath, type FreePath } from './path';
import { keyed, soft, valueNoise, type Keyed } from './random';

export function composeBegegnung(s: Settings, W: number, H: number): Composition {
  const kA = keyed(s.seed, 'begegnung');
  const kB = keyed(s.seedB, 'begegnung-b');
  const p = s.params;
  const short = Math.min(W, H);
  const M = GEOMETRY_MARGIN;
  const vertical = H >= W * 0.87; // Hochformat: Felder oben und unten
  const r = kA.stream('bahn', 'auto', 'form');

  /* ---------- Bahn (vom Verhältnis der Felder verschoben) ---------- */
  const autoNorm = vertical
    ? [{ x: -0.02, y: 0.5 + 0.03 * soft(r) }, { x: 0.33, y: 0.45 + 0.04 * soft(r) }, { x: 0.68, y: 0.56 + 0.04 * soft(r) }, { x: 1.02, y: 0.49 + 0.03 * soft(r) }]
    : [{ x: 0.5 + 0.03 * soft(r), y: -0.02 }, { x: 0.45 + 0.04 * soft(r), y: 0.33 }, { x: 0.56 + 0.04 * soft(r), y: 0.68 }, { x: 0.49 + 0.03 * soft(r), y: 1.02 }];
  const baseNorm = s.path ?? autoNorm;
  const shift = ((p.fieldRatio - 50) / 100) * 0.8;
  const offset = vertical ? { x: 0, y: shift } : { x: shift, y: 0 };
  const pathPts = baseNorm.map((q) => toPx({ x: q.x + offset.x, y: q.y + offset.y }, W, H));
  const bw = bahnWidth((p.pathWidth / 100) * short, kA);
  const path = buildPath(pathPts, { W, H, margin: M, halfWidth: (q) => bw(q) });

  const edgeA: V = vertical ? { x: W / 2, y: -M * 0.5 } : { x: -M * 0.5, y: H / 2 };
  const sideA = path.nearest(edgeA.x, edgeA.y).side;
  const sideB = -sideA;
  const inFrame = (x: number, y: number, m: number) => x > -m && x < W + m && y > -m && y < H + m;

  /* ---------- sichtbarer Abschnitt der Bahn und Schwerpunkt ---------- */
  const vis = path.samples.filter((q) => q.x > W * 0.06 && q.x < W * 0.94 && q.y > H * 0.06 && q.y < H * 0.94);
  const s0 = vis.length ? vis[0].s : 0;
  const s1 = vis.length ? vis[vis.length - 1].s : path.length;
  let sE = (s0 + s1) / 2 + (s1 - s0) * 0.12 * soft(r);
  if (s.emphasis) sE = path.nearest(s.emphasis.x * W, s.emphasis.y * H).s;
  const eq = path.at(sE);
  const emphasisPx: V = s.emphasis ? toPx(s.emphasis, W, H) : { x: eq.x, y: eq.y };

  /* ---------- Endpunktpaare ---------- */
  const pr = kA.stream('paare', 'lage', 'verteilung');
  const K = 5 + Math.floor(pr() * 4);
  const span = (s1 - s0) * 0.82;
  const pairs: { s: number; a: V; b: V; rp: number }[] = [];
  for (let i = 0; i < K; i++) {
    const f = (i + 0.5) / K - 0.5 + 0.25 * soft(pr) / K;
    const sq = Math.min(s1 - 10, Math.max(s0 + 10, sE + f * span * (0.75 + 0.25 * Math.abs(f) * 2)));
    const qa = path.at(sq);
    const qb = path.at(sq + 14 * soft(pr));
    const na = { x: -qa.ty * sideA, y: qa.tx * sideA };
    const nb = { x: -qb.ty * sideB, y: qb.tx * sideB };
    pairs.push({
      s: sq,
      a: { x: qa.x + na.x * (qa.hw + 9 + 4 * pr()), y: qa.y + na.y * (qa.hw + 9 + 4 * pr()) },
      b: { x: qb.x + nb.x * (qb.hw + 11 + 6 * pr()), y: qb.y + nb.y * (qb.hw + 11 + 6 * pr()) },
      rp: short * (0.011 + 0.011 * pr()),
    });
  }

  /* ---------- Startpunkte ---------- */
  const autoStarts = (k: Keyed, side: 'A' | 'B'): V[] => {
    const rr = k.stream('start', side, 'auto');
    const n = side === 'A' ? 2 + Math.floor(rr() * 3) : 2 + Math.floor(rr() * 2);
    const out: V[] = [];
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5 + 0.35 * soft(rr)) / n;
      const along = side === 'A' ? 0.12 + 0.76 * f : 0.2 + 0.6 * f;
      const edgePos = side === 'A' ? -0.005 : 1.005;
      out.push(vertical ? { x: along * W, y: edgePos * H } : { x: edgePos * W, y: along * H });
    }
    return out;
  };
  const startsAPx = s.starts ? s.starts.map((q) => toPx(q, W, H)) : autoStarts(kA, 'A');
  const startsBPx = s.startsB ? s.startsB.map((q) => toPx(q, W, H)) : autoStarts(kB, 'B');

  /* ---------- zwei Felder ---------- */
  const edge = p.edgeDensity / 100;
  const PAD = 7;
  const towardBahn = (x: number, y: number): V => {
    const q = path.nearest(x, y);
    const dx = q.fx - x, dy = q.fy - y;
    const L = Math.hypot(dx, dy) || 1;
    return { x: dx / L, y: dy / L };
  };
  const makeSide = (side: 'A' | 'B', k: Keyed, startsPx: V[]): Skeleton => {
    const fine = side === 'A';
    const sg = fine ? sideA : sideB;
    const mask = valueNoise(k, 'maske', fine ? 150 : 210);
    const spacing = short * (fine ? 0.0125 : 0.03);
    const pairSeeds = pairs.map((q) => (fine ? q.a : q.b));
    const attractors = poisson({
      x0: -M * 0.3, y0: -M * 0.3, x1: W + M * 0.3, y1: H + M * 0.3, rMin: spacing * 0.45,
      radius: (x, y) => {
        const c = path.clearance(x, y);
        const near = Math.exp(-c / (short * 0.22));
        const e = Math.hypot(x - emphasisPx.x, y - emphasisPx.y);
        return spacing * (fine ? 1.9 - 0.9 * near : 2 - 1.3 * near) * (1 - 0.4 * edge * Math.exp(-c / 50)) * (1 - 0.2 * Math.exp(-(e * e) / (2 * 180 * 180)));
      },
      inside: (x, y) => {
        const q = path.nearest(x, y);
        if (q.side !== sg || q.d - q.hw < PAD + 3) return false;
        const c = q.d - q.hw;
        // offene Partien: fern der Bahn stärker, im ruhigen Feld großzügiger
        const t = Math.min(1, c / (short * 0.35));
        return mask(x, y) < (fine ? 0.55 : 0.5) - (fine ? 0.5 : 0.8) * t * t;
      },
      rng: k.stream('ziele', side, 'poisson'),
      seeds: pairSeeds,
      limit: 7000,
    });
    const curl = valueNoise(k, 'richtung', fine ? 120 : 260);
    const starts: Start[] = startsPx.map((q, i) => {
      const d = towardBahn(q.x, q.y);
      return { x: q.x, y: q.y, dx: d.x, dy: d.y, strength: [1, 0.78, 0.62, 0.5][i] ?? 0.45, id: `${side}${i + 1}` };
    });
    const irr = p.irregularity / 100;
    return grow(side, {
      starts, attractors,
      influence: short * (fine ? 0.05 : 0.12), kill: short * (fine ? 0.008 : 0.017), step: short * (fine ? 0.0042 : 0.0075),
      cone: (((fine ? p.spread + 30 : p.spread + 22) * Math.PI) / 180),
      maxNodes: fine ? 4500 : 1800, maxRounds: 600,
      wPrev: fine ? 0.3 : 0.5, wField: fine ? 0.3 : 0.4, wNoise: fine ? 0.3 + 1.0 * irr : 0.1 + 0.3 * irr,
      field: (x, y) => {
        const d = towardBahn(x, y);
        const a = curl(x, y) * (fine ? 0.9 : 0.35);
        return { x: d.x * Math.cos(a) - d.y * Math.sin(a), y: d.x * Math.sin(a) + d.y * Math.cos(a) };
      },
      noise: (x, y) => curl(x + 500, y - 300),
      path, pathPad: PAD, inside: (x, y) => inFrame(x, y, M) && path.nearest(x, y).side === sg,
      runIn: fine ? 20 : 12,
    }, { widthScale: fine ? 0.55 : 1.25, taperShift: fine ? 0.12 : -0.12, alwaysGen0: true, rootIds: starts.map((q) => q.id) });
  };
  const skA = makeSide('A', kA, startsAPx);
  const skB = makeSide('B', kB, startsBPx);

  /* ---------- Kreisgruppen ---------- */
  const seeds: GroupSeed[] = [];
  const addSide = (sk: Skeleton, k: Keyed, fine: boolean) => {
    const cand: { node: number; R: number; score: number }[] = [];
    sk.nodes.forEach((n, i) => {
      const leaf = n.children.length === 0;
      const b = sk.branches[sk.branchOf[i]];
      if (!leaf && (b.gen === 0 || i % (fine ? 5 : 9) !== 0)) return;
      if (!inFrame(n.x, n.y, M * 0.6)) return;
      const v = k.unit('gruppe', i, 'groesse');
      let R = fine ? short * (0.005 + 0.013 * v ** 1.5) * (leaf ? 1.2 : 0.75) : short * (0.017 + 0.03 * v ** 1.2) * (leaf ? 1 : 0.7);
      R = Math.min(R, path.clearance(n.x, n.y) - 1.5);
      if (R < 2) return;
      cand.push({ node: i, R, score: (leaf ? 1 : 0) + R / short * 10 + 0.4 * k.unit('gruppe', i, 'prio') });
    });
    cand.sort((a, b) => b.score - a.score || a.node - b.node);
    const acc: { x: number; y: number; R: number }[] = [];
    const sep = fine ? 0.72 : 1.0;
    for (const c of cand) {
      const n = sk.nodes[c.node];
      if (acc.some((q) => Math.hypot(q.x - n.x, q.y - n.y) < sep * (q.R + c.R))) continue;
      acc.push({ x: n.x, y: n.y, R: c.R });
      const q = path.nearest(n.x, n.y);
      seeds.push({
        id: `${sk.key}-g${c.node}`, cx: n.x, cy: n.y, R: c.R, recipe: fine ? 'buendel' : 'offen', family: fine ? 'main' : 'companion',
        accentRank: (q.d - q.hw) / short + 0.3, threshold: -c.score, anchor: sk.branches[sk.branchOf[c.node]].id, layer: 'gruppen',
        nFactor: fine ? 0.8 + 0.6 * k.unit('gruppe', c.node, 'n') : 0.35 + 0.2 * k.unit('gruppe', c.node, 'n'),
        gapFactor: fine ? 0.35 : 1.6,
      });
    }
    return acc;
  };
  addSide(skA, kA, true);
  addSide(skB, kB, false);

  // Endpunktpaare: einander zugewandt, ähnliche Radien, gemeinsamer Akzent
  const idxA = new NodeIndex(skA.nodes);
  const idxB = new NodeIndex(skB.nodes);
  pairs.forEach((q, i) => {
    const na = idxA.nearest(q.a.x, q.a.y, 18);
    const nb = idxB.nearest(q.b.x, q.b.y, 22);
    if (na.i < 0 || nb.i < 0) return;
    const place = (sk: Skeleton, ni: number, R: number, tag: string) => {
      const n = sk.nodes[ni];
      const qq = path.nearest(n.x, n.y);
      const c = qq.d - qq.hw;
      const back = Math.max(0, R + 2 - c);
      const ax = n.x - qq.fx, ay = n.y - qq.fy;
      const al = Math.hypot(ax, ay) || 1;
      const cx = n.x + (ax / al) * back;
      const cy = n.y + (ay / al) * back;
      // bisherige Gruppen an diesem Knoten ersetzen
      for (let j = seeds.length - 1; j >= 0; j--) if (Math.hypot(seeds[j].cx - cx, seeds[j].cy - cy) < (seeds[j].R + R) * 0.8 && seeds[j].id.startsWith(sk.key + '-')) seeds.splice(j, 1);
      seeds.push({
        id: `paar${i + 1}-${tag}`, cx, cy, R, recipe: 'paar', family: tag === 'a' ? 'main' : 'companion', accentRank: -1, accentAlways: true,
        threshold: -10, anchor: sk.branches[sk.branchOf[ni]].id, layer: 'gruppen', nFactor: 1, gapFactor: 1,
      });
    };
    place(skA, na.i, q.rp * (0.94 + 0.08 * kA.unit('paar', i, 'ra')), 'a');
    place(skB, nb.i, q.rp * (1.0 + 0.1 * kB.unit('paar', i, 'rb')), 'b');
  });
  const th = rankThresholds(seeds, (g) => -g.threshold);
  for (const g of seeds) g.threshold = th.get(g.id)!;

  seeds.push(...makeSaum(path, kA, edge, W, H, (x, y) => inFrame(x, y, 0)));

  /* ---------- Hintergrund: Feldlinien beider Richtungsfelder ---------- */
  const background = flowLines(path, W, H, short, kA, sideA, kB, M);

  return {
    W, H, path, skeletons: [skA, skB], links: [], seeds, background,
    anchors: {
      path: baseNorm.map((q) => ({ ...q })),
      starts: startsAPx.map((q) => toNorm(q, W, H)),
      startsB: startsBPx.map((q) => toNorm(q, W, H)),
      center: null,
      emphasis: toNorm(emphasisPx, W, H),
    },
    pathOffset: offset,
    notes: [],
  };
}

function flowLines(path: FreePath, W: number, H: number, short: number, kA: Keyed, sideA: number, kB: Keyed, M: number): BgItem[] {
  const out: BgItem[] = [];
  const gap = short * 0.075;
  for (let gx = gap / 2; gx < W; gx += gap) {
    for (let gy = gap / 2; gy < H; gy += gap) {
      const q0 = path.nearest(gx, gy);
      if (q0.d - q0.hw < 14) continue;
      const isA = q0.side === sideA;
      const k = isA ? kA : kB;
      const curl = valueNoise(k, 'richtung', isA ? 120 : 260);
      const jitter = k.stream('feldlinie', `${Math.round(gx)}-${Math.round(gy)}`, 'start');
      let x = gx + (jitter() - 0.5) * gap * 0.6;
      let y = gy + (jitter() - 0.5) * gap * 0.6;
      const pts: V[] = [{ x, y }];
      for (let st = 0; st < 12; st++) {
        const q = path.nearest(x, y);
        if (q.d - q.hw < 10 || q.side !== q0.side) break;
        const dx = q.fx - x, dy = q.fy - y;
        const L = Math.hypot(dx, dy) || 1;
        const a = curl(x, y) * (isA ? 0.9 : 0.35);
        const ux = dx / L, uy = dy / L;
        x += (ux * Math.cos(a) - uy * Math.sin(a)) * 6;
        y += (ux * Math.sin(a) + uy * Math.cos(a)) * 6;
        if (x < -M || x > W + M || y < -M || y > H + M) break;
        pts.push({ x, y });
      }
      if (pts.length >= 5 && jitter() < 0.7) out.push({ id: `feld-${isA ? 'a' : 'b'}-${Math.round(gx)}-${Math.round(gy)}`, kind: 'curve', data: catmullBezier(pts), weight: isA ? 0.8 : 1 });
    }
  }
  return out;
}
