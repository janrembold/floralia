/**
 * A · Mineralgarten – gerichtetes Wachstum.
 *
 * Ein längliches, leicht gebogenes Feld wächst von der linken Kante diagonal
 * ins Blatt. Drei bis fünf Adern (Space Colonization mit anisotroper
 * Zielpunktverteilung) laufen hindurch, die freie Bahn führt längs durch das
 * Feld und tritt unten rechts ins offene Papier aus. An ihrer Mündung sitzen
 * zwei große Inseln; die Lücke zwischen ihnen ist der erste Blickpunkt.
 * Inseln aus gepackten Kreisen besetzen die Räume zwischen den Adern.
 */

import { grow, GEOMETRY_MARGIN, makeSaum, NodeIndex, rankThresholds, toNorm, toPx, type BgItem, type Composition, type GroupSeed } from './compose';
import { catmullBezier, poisson, type V } from './geom';
import type { Settings } from './params';
import { bahnWidth, buildPath } from './path';
import { keyed, noise1, smoothstep, soft, valueNoise } from './random';
import type { Start } from './colonize';

export function composeMineral(s: Settings, W: number, H: number): Composition {
  const k = keyed(s.seed, 'mineral');
  const p = s.params;
  const short = Math.min(W, H);
  const M = GEOMETRY_MARGIN;
  const notes: string[] = [];

  /* ---------- Feld: gebogene Spine mit abnehmender Breite ---------- */
  const r = k.stream('feld', 'spine', 'form');
  const s0 = { x: -0.04 * W, y: H * (0.6 + 0.06 * soft(r)) };
  const s3 = { x: W * (0.8 + 0.06 * r()), y: H * (0.2 + 0.06 * soft(r)) };
  const mid = { x: (s0.x + s3.x) / 2 + W * 0.02 * soft(r), y: (s0.y + s3.y) / 2 + H * (0.07 + 0.04 * r()) };
  const fw0 = short * (0.27 + 0.04 * r());
  const fw1 = short * (0.13 + 0.03 * r());
  const spine = buildPath([s0, mid, s3], {
    W, H, margin: M, extend: false,
    halfWidth: (q, L) => {
      const t = q / L;
      return fw0 + (fw1 - fw0) * smoothstep(0, 1, t);
    },
  });
  const edgeNoise = valueNoise(k, 'feld-rand', 70);
  const inField = (x: number, y: number) => spine.clearance(x, y) < 10 * edgeNoise(x, y);
  const spineT = (x: number, y: number) => {
    const q = spine.nearest(x, y);
    return { tx: q.tx, ty: q.ty, t: q.s / spine.length };
  };

  /* ---------- Bahn ---------- */
  const fieldAt = (t: number) => spine.at(t * spine.length);
  const autoPath: V[] = (() => {
    const a = fieldAt(0.42);
    const b = fieldAt(0.66);
    const nb = { x: -b.ty, y: b.tx };
    const rr = k.stream('bahn', 'auto', 'punkte');
    return [
      { x: 0, y: fieldAt(0.05).y + H * 0.015 * soft(rr) },
      { x: a.x, y: a.y + H * 0.015 * soft(rr) },
      { x: b.x + nb.x * b.hw * 0.55, y: b.y + nb.y * b.hw * 0.55 },
      { x: W * (0.9 + 0.04 * rr()), y: H * (0.9 + 0.04 * rr()) },
    ];
  })();
  const pathPts = s.path ? s.path.map((q) => toPx(q, W, H)) : autoPath;
  const bw = bahnWidth((p.pathWidth / 100) * short, k);
  const path = buildPath(pathPts, { W, H, margin: M, halfWidth: (q) => bw(q) });

  /* ---------- Mündung: wo die Bahn das Feld verlässt ---------- */
  let mouthS = -1;
  let wasInside = false;
  for (const q of path.samples) {
    const inside = spine.clearance(q.x, q.y) < 0;
    if (inside) wasInside = true;
    else if (wasInside && q.x > 0 && q.x < W && q.y > 0 && q.y < H) {
      mouthS = q.s;
      break;
    }
  }
  if (mouthS < 0) {
    // Bahn verlässt das Feld nicht im Bild: Mündung am sichtbaren Punkt, der der Feldspitze am nächsten liegt
    let best = Infinity;
    for (const q of path.samples) {
      if (q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
      const d = Math.hypot(q.x - s3.x, q.y - s3.y);
      if (d < best) { best = d; mouthS = q.s; }
    }
    if (mouthS < 0) mouthS = path.length / 2;
  }
  const mouth = path.at(Math.max(0, mouthS - 30));
  const mN = { x: -mouth.ty, y: mouth.tx };
  const emphasisPx = s.emphasis ? toPx(s.emphasis, W, H) : { x: mouth.x, y: mouth.y };
  const R1 = short * 0.085;
  const R2 = short * 0.066;
  const mouthIslands = [
    { x: mouth.x + mN.x * (mouth.hw + R1 + 10), y: mouth.y + mN.y * (mouth.hw + R1 + 10), R: R1 },
    { x: mouth.x - mN.x * (mouth.hw + R2 + 10) - mouth.tx * 18, y: mouth.y - mN.y * (mouth.hw + R2 + 10) - mouth.ty * 18, R: R2 },
  ];

  /* ---------- Startpunkte der Adern ---------- */
  const autoStarts: V[] = (() => {
    const rr = k.stream('adern', 'auto', 'starts');
    const n = 3 + Math.floor(rr() * 3);
    const left = spine.at(spine.nearest(-0.005 * W, s0.y).s);
    const hw = left.hw * 0.82;
    const out: V[] = [];
    for (let i = 0; i < n; i++) {
      const f = -1 + (2 * (i + 0.5)) / n + soft(rr) * 0.12;
      let y = left.y + f * hw;
      // nicht im Kern der Bahn starten
      for (let g = 0; g < 20 && path.clearance(-0.005 * W, y) < 14; g++) y += f >= 0 ? 4 : -4;
      out.push({ x: -0.005 * W, y });
    }
    return out;
  })();
  const startPx = s.starts ? s.starts.map((q) => toPx(q, W, H)) : autoStarts;
  const centerY = spine.at(spine.nearest(0, s0.y).s).y;
  const order = startPx.map((q, i) => ({ i, d: Math.abs(q.y - centerY) })).sort((a, b) => a.d - b.d || a.i - b.i);
  const strengthOf = new Map(order.map((o, rank) => [o.i, [1, 0.74, 0.56, 0.44, 0.36][rank] ?? 0.32]));
  const starts: Start[] = startPx.map((q, i) => {
    const t = spineT(q.x, q.y);
    return { x: q.x, y: q.y, dx: t.tx, dy: t.ty, strength: strengthOf.get(i)!, id: `ader${i + 1}` };
  });

  const edge = p.edgeDensity / 100;
  /* ---------- Inseln zuerst: große Scheiben im Feld, Adern laufen dazwischen ---------- */
  const islandCand = poisson({
    x0: -M * 0.2, y0: -M * 0.2, x1: W + M * 0.2, y1: H + M * 0.2, rMin: 10, radius: () => 10,
    inside: (x, y) => spine.clearance(x, y) < -6 && path.clearance(x, y) > 20,
    rng: k.stream('inseln', 'kandidaten', 'poisson'), limit: 8000,
  });
  const sizeOf = (x: number, y: number, i: number) => {
    const v = k.unit('inseln', i, 'groesse');
    const t = spineT(x, y).t;
    const e = Math.hypot(x - emphasisPx.x, y - emphasisPx.y);
    const c = path.clearance(x, y);
    const nearBahn = 1 - 0.55 * edge * Math.exp(-c / 60);
    return short * (0.012 + 0.074 * v ** 2.4) * (1 - 0.45 * t) * nearBahn * (1 + 0.5 * Math.exp(-(e * e) / (2 * 170 * 170)));
  };
  const VEIN_GAP = short * 0.042;
  const layout: { x: number; y: number; R: number; mouth: boolean }[] = mouthIslands
    .filter((m) => path.clearance(m.x, m.y) > m.R + 6)
    .map((m) => ({ ...m, mouth: true }));
  const ranked = islandCand.map((c, i) => ({ c, i, R: sizeOf(c.x, c.y, i) })).sort((a, b) => b.R - a.R || a.i - b.i);
  for (const q of ranked) {
    if (layout.length >= 22) break;
    const R = Math.min(q.R, path.clearance(q.c.x, q.c.y) - 14);
    if (R < short * 0.03) continue;
    if (spine.clearance(q.c.x, q.c.y) > -R * 0.35) continue;
    // Ansatz der Adern freihalten
    if (startPx.some((st) => Math.hypot(st.x - q.c.x, st.y - q.c.y) < R + short * 0.09)) continue;
    if (layout.every((o) => Math.hypot(o.x - q.c.x, o.y - q.c.y) >= o.R + R + VEIN_GAP)) layout.push({ x: q.c.x, y: q.c.y, R, mouth: false });
  }

  /* ---------- Zielpunkte: anisotrop entlang der Feldachse, verdichtet an der Bahn ---------- */
  const PAD = 9;
  const base = short * 0.016;
  const reserved = (x: number, y: number) => layout.some((m) => Math.hypot(x - m.x, y - m.y) < m.R + 5);
  const attractors = poisson({
    x0: -M * 0.3, y0: -M * 0.3, x1: W + M * 0.3, y1: H + M * 0.3,
    rMin: base * 0.5,
    radius: (x, y) => {
      const c = path.clearance(x, y);
      const e = Math.hypot(x - emphasisPx.x, y - emphasisPx.y);
      return base * (1 - 0.5 * edge * Math.exp(-c / 45)) * (1 - 0.15 * Math.exp(-(e * e) / (2 * 160 * 160)));
    },
    inside: (x, y) => inField(x, y) && path.clearance(x, y) > PAD + 2 && !reserved(x, y),
    aniso: (x, y) => {
      const t = spineT(x, y);
      return { tx: t.tx, ty: t.ty, k: 1.8 };
    },
    rng: k.stream('adern', 'ziele', 'poisson'),
    limit: 6000,
  });

  const noiseF = valueNoise(k, 'adern-rauschen', 110);
  const cone = ((p.spread * 1.3 + 25) * Math.PI) / 180;
  const sk = grow('adern', {
    starts, attractors, influence: short * 0.07, kill: short * 0.012, step: short * 0.0058,
    cone, maxNodes: 5000, maxRounds: 500, wPrev: 0.5, wField: 0.35, wNoise: 0.25 + 0.9 * (p.irregularity / 100),
    field: (x, y, dx, dy) => {
      const t = spineT(x, y);
      let fx = t.tx, fy = t.ty;
      const q = path.nearest(x, y);
      const c = q.d - q.hw;
      if (c < 55) {
        const w = 1 - c / 55;
        const sg = q.tx * dx + q.ty * dy >= 0 ? 1 : -1;
        const ax = x - q.fx, ay = y - q.fy;
        const al = Math.hypot(ax, ay) || 1;
        fx = fx * (1 - w) + (q.tx * sg + (ax / al) * 0.35) * w;
        fy = fy * (1 - w) + (q.ty * sg + (ay / al) * 0.35) * w;
      }
      const L = Math.hypot(fx, fy) || 1;
      return { x: fx / L, y: fy / L };
    },
    noise: (x, y) => noiseF(x, y),
    path, pathPad: PAD,
    inside: (x, y) => x > -M && x < W + M && y > -M && y < H + M && !reserved(x, y),
    runIn: 14,
  }, { widthScale: 1, taperShift: 0, alwaysGen0: true, rootIds: starts.map((q) => q.id) });

  /* ---------- Inseln an die gewachsenen Adern anpassen und verankern ---------- */
  const idx = new NodeIndex(sk.nodes);
  const islands = layout.map((isl) => {
    const n = idx.nearest(isl.x, isl.y, isl.R + 200);
    const R = n.i < 0 ? isl.R : Math.min(isl.R, n.d - 4);
    return { ...isl, R, node: n.i };
  }).filter((isl) => isl.R >= 5);
  // kleinere Inseln in den verbliebenen Räumen zwischen den Adern
  const avail = (x: number, y: number) => {
    const n = idx.nearest(x, y, 140);
    const dn = n.i < 0 ? 140 : n.d - 4;
    const t = spineT(x, y).t;
    const c = path.clearance(x, y);
    const maxR = short * (0.04 - 0.015 * t) * (1 - 0.5 * edge * Math.exp(-c / 60));
    return Math.min(dn - 2, c - 13, maxR, -spine.clearance(x, y) + 6);
  };
  const fillCand = islandCand.map((c, i) => ({ c, i, a: avail(c.x, c.y) * (0.75 + 0.25 * k.unit('inseln', i, 'fuell')) })).filter((q) => q.a >= 4.5).sort((a, b) => b.a - a.a || a.i - b.i);
  for (const q of fillCand) {
    if (islands.length >= 80) break;
    if (islands.every((o) => Math.hypot(o.x - q.c.x, o.y - q.c.y) >= o.R + q.a + 3)) {
      const n = idx.nearest(q.c.x, q.c.y, 200);
      islands.push({ x: q.c.x, y: q.c.y, R: q.a, mouth: false, node: n.i });
    }
  }
  // nach Größe absteigend: die größten bekommen Facetten
  const maxR = Math.max(...islands.map((i) => i.R), 1);
  const ir = k.stream('inseln', 'auswahl', 'form');
  const seeds: GroupSeed[] = islands.map((isl, i) => {
    const id = isl.mouth ? `insel-m${i + 1}` : `insel-${Math.round(isl.x)}-${Math.round(isl.y)}`;
    const anchor = isl.node >= 0 ? sk.branches[sk.branchOf[isl.node]].id : null;
    const side = path.nearest(isl.x, isl.y).side;
    const e = Math.hypot(isl.x - emphasisPx.x, isl.y - emphasisPx.y);
    return {
      id, cx: isl.x, cy: isl.y, R: isl.R, recipe: 'insel', family: side > 0 ? 'main' : 'companion',
      accentRank: e / short, threshold: 0, anchor, layer: 'gruppen',
      nFactor: 0.7 + 0.6 * ir(), gapFactor: 0.5 + 1.3 * ir(),
    };
  });
  // Facetten: höchstens vier der größten Inseln
  const bySize = [...seeds].sort((a, b) => b.R - a.R || (a.id < b.id ? -1 : 1));
  const nFacet = s.facets ? Math.round((p.facetShare / 100) * 4) : 0;
  bySize.slice(0, nFacet).forEach((g) => {
    if (g.R > maxR * 0.45 && g.R > 22) g.recipe = 'mineral';
  });
  const th = rankThresholds(seeds, (g) => (g.id.startsWith('insel-m') ? 10 : 0) + g.R / maxR + 0.35 * k.unit('inseln', g.id, 'prio'));
  for (const g of seeds) g.threshold = th.get(g.id)!;

  /* ---------- Saum aus kleinen Kreisen entlang der Bahn ---------- */
  seeds.push(...makeSaum(path, k, edge, W, H, (x, y, sq) => spine.clearance(x, y) < 18 || (sq > mouthS && sq < mouthS + 150 + 120 * edge)));

  /* ---------- Hintergrund: Schichtlinien um das Feld ---------- */
  const background: BgItem[] = [];
  const strataNoise = noise1(k, 'schichten', 90);
  for (const side of [1, -1]) {
    for (let j = 1; j <= 5; j++) {
      let run: V[] = [];
      let part = 0;
      const flush = () => {
        if (run.length >= 4) background.push({ id: `schicht-${side > 0 ? 'o' : 'u'}${j}-${part}`, kind: 'curve', data: catmullBezier(run), weight: 1 - j / 6.5 });
        run = [];
        part++;
      };
      for (let sq = 0; sq < spine.length; sq += 7) {
        const q = spine.at(sq);
        const off = q.hw + j * (13 + 2.5 * j) + 6 * strataNoise(sq + j * 300);
        const x = q.x - q.ty * side * off;
        const y = q.y + q.tx * side * off;
        const ok = x > -M && x < W + M && y > -M && y < H + M && path.clearance(x, y) > 4 && spine.clearance(x, y) > 6 && strataNoise(sq * 1.7 + j * 77 + side * 31) > -0.55;
        if (ok) run.push({ x, y });
        else flush();
      }
      flush();
    }
  }

  return {
    W, H, path, skeletons: [sk], links: [], seeds, background,
    anchors: {
      path: pathPts.map((q) => toNorm(q, W, H)),
      starts: startPx.map((q) => toNorm(q, W, H)),
      startsB: [],
      center: null,
      emphasis: toNorm(emphasisPx, W, H),
    },
    pathOffset: { x: 0, y: 0 },
    notes,
  };
}
