/**
 * Projektzustand → Komposition (Felder, Skelette, Kandidaten) → Gruppeninhalte
 * → Aktivierung (Mengenregler, Eingriffe) → Farbzuweisung → geordnete Szene.
 *
 * Abhängigkeiten werden zwischengespeichert:
 *   Stufe 1  Komposition: Seed, Bildtyp, Format, Bahn, Startpunkte, Zentrum, Schwerpunkt,
 *            Spreizung, Unregelmäßigkeit, Bahnbreite, Randverdichtung, Bildtyp-Regler
 *   Stufe 2  Gruppeninhalte: Kreise pro Gruppe, Innenringe, Größenstreuung, Packungsabstand, Facetten
 *   Stufe 3  Astsilhouetten: Stammstärke, Feinheit
 * Mengenregler, Größe, Ausschnitt, Farbe und Linie wirken erst danach und
 * verändern keine Kandidatengeometrie.
 */

import { BACKDROP_LAYER, BACKDROPS, backdropCommands } from './backdrop';
import { activeBranches, outline, smoothBranch, type Branch } from './colonize';
import { GEOMETRY_MARGIN, type Composition, type GroupSeed, type Skeleton } from './compose';
import { composeBegegnung } from './begegnung';
import { composeMineral } from './mineral';
import { composeSonne } from './sonne';
import { facetLines, packGroup, seedHead, type GCircle, type GLine, type GroupGeom } from './packing';
import { resolveColors, resolvePalette, type ResolvedColors } from './palettes';
import { viewportFor, type Kind, type Settings } from './params';
import { pathGuide } from './path';
import { ALGORITHM_VERSION, clamp, keyed, lerp } from './random';
import { catmullBezier, sampleBezier } from './geom';
import { SCENE_VERSION, type CircleCmd, type DrawCmd, type GroupInfo, type LayerInfo, type Scene } from './scene';

export const GENERATOR_VERSION = '2.0.0';
export const GENERATOR_ID = `floralia-${GENERATOR_VERSION}/${ALGORITHM_VERSION}`;
export const MAX_CIRCLES = 400000;
/** Mindestknotenzahl eines Wurzelbaums, damit er gezeichnet wird */
const STUB_NODES = 16;

export class BudgetError extends Error {
  constructor(message: string, readonly reducible: string[]) {
    super(message);
    this.name = 'BudgetError';
  }
}

/* ---------------- Zwischenspeicher ---------------- */

const cache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  if (cache.has(key)) {
    const v = cache.get(key) as T;
    cache.delete(key);
    cache.set(key, v);
    return v;
  }
  const v = make();
  cache.set(key, v);
  if (cache.size > 30) cache.delete(cache.keys().next().value as string);
  return v;
}

export function compositionKey(s: Settings): string {
  const p = s.params;
  return JSON.stringify([
    'komposition', ALGORITHM_VERSION, s.kind, s.seed, s.kind === 'begegnung' ? s.seedB : 0, s.aspect, s.path, s.starts, s.startsB, s.center, s.emphasis,
    p.spread, p.irregularity, p.pathWidth, p.edgeDensity, s.kind === 'sonne' ? p.opening : 0, s.kind === 'begegnung' ? p.fieldRatio : 0,
  ]);
}

export function composition(s: Settings): Composition {
  const { width: W, height: H } = viewportFor(s.aspect);
  return memo(compositionKey(s), () => {
    if (s.kind === 'mineral') return composeMineral(s, W, H);
    if (s.kind === 'sonne') return composeSonne(s, W, H);
    return composeBegegnung(s, W, H);
  });
}

/* ---------------- Stufe 2: Gruppeninhalte ---------------- */

function buildGroup(s: Settings, g: GroupSeed): GroupGeom {
  const p = s.params;
  const k = keyed(g.id.startsWith('B-') || g.id.endsWith('-b') ? s.seedB : s.seed, s.kind);
  const rng = k.stream('gruppe', g.id, 'inhalt');
  const spread = p.sizeSpread / 100;
  const gap = (p.packingGap / 100) * g.gapFactor;
  const n0 = p.circlesPerGroup * g.nFactor;
  let circles: GCircle[] = [];
  let lines: GLine[] = [];
  const outer = (filled: boolean): GCircle => ({ key: 'aussen', dx: 0, dy: 0, r: g.R, role: 'outer', tone: filled ? 0.9 : 0.5, u: filled ? 1 : 0 });
  switch (g.recipe) {
    case 'insel': {
      const n = n0 * clamp(g.R / 45, 0.35, 1.6);
      circles = packGroup({ R: g.R * 0.94, n, spread, gap, innerRings: p.innerRings, overlap: 0.07, fill: 0.5, rng, selectiveFill: true });
      if (rng() < 0.55) circles.unshift(outer(false));
      break;
    }
    case 'mineral': {
      circles = [outer(true), ...packGroup({ R: g.R * 0.9, n: n0 * 0.6, spread, gap: gap + 0.1, innerRings: Math.min(p.innerRings, 2), overlap: 0.05, fill: 0.3, rng, selectiveFill: true })];
      lines = facetLines(g.R, k.stream('gruppe', g.id, 'facetten'));
      break;
    }
    case 'punkt': {
      circles = [{ key: 'p', dx: 0, dy: 0, r: g.R, role: 'dot', tone: 0.55 + 0.3 * rng(), u: rng() }];
      const extra = Math.round(g.nFactor) - 1;
      for (let i = 0; i < extra; i++) {
        const a = rng() * Math.PI * 2;
        circles.push({ key: `s${i}`, dx: Math.cos(a) * g.R * 2.1, dy: Math.sin(a) * g.R * 2.1, r: g.R * 0.45, role: 'dot', tone: 0.4, u: 1 });
      }
      break;
    }
    case 'ring': {
      circles = [{ key: 'ring', dx: 0, dy: 0, r: g.R, role: 'ring', tone: 0.5, u: 0 }];
      const ecc = rng() < 0.3;
      const ea = rng() * Math.PI * 2;
      for (let j = 0; j < p.innerRings; j++) {
        const rr = g.R * (0.72 - 0.16 * j) * (1 - 0.3 * spread * rng());
        if (rr < 1.2) break;
        const off = ecc ? (g.R - rr) * 0.45 : 0;
        circles.push({ key: `i${j}`, dx: Math.cos(ea) * off, dy: Math.sin(ea) * off, r: rr, role: 'inner', tone: 0.4 - 0.08 * j, u: 0 });
      }
      break;
    }
    case 'koerper': {
      const n = Math.max(3, Math.round(n0));
      const sr = ((g.R * 0.8) / Math.sqrt(n)) * (0.45 + 0.35 * (1 - gap));
      circles = [{ key: 'koerper', dx: 0, dy: 0, r: g.R, role: 'body', tone: 0.35, u: 1 }, ...seedHead(g.R * 0.8, n, sr * (0.7 + 0.6 * spread), rng() * 6.28)];
      break;
    }
    case 'buendel': {
      circles = packGroup({ R: g.R, n: Math.max(3, n0 * clamp(g.R / 14, 0.5, 1.4)), spread, gap, innerRings: Math.min(p.innerRings, 1), overlap: 0.18, fill: 0.62, rng, selectiveFill: false });
      break;
    }
    case 'offen': {
      circles = [{ key: 'aussen', dx: 0, dy: 0, r: g.R, role: 'ring', tone: 0.45, u: 0 }, ...packGroup({ R: g.R * 0.82, n: Math.max(2, n0), spread, gap: gap + 0.2, innerRings: p.innerRings, overlap: 0.04, fill: 0.28, rng, selectiveFill: true })];
      break;
    }
    case 'paar': {
      circles = [
        { key: 'kern', dx: 0, dy: 0, r: g.R * 0.5, role: 'body', tone: 0.3, u: 1 },
        { key: 'ring', dx: 0, dy: 0, r: g.R, role: 'ring', tone: 0.35, u: 0 },
      ];
      if (p.innerRings > 0) circles.push({ key: 'i0', dx: 0, dy: 0, r: g.R * 0.75, role: 'inner', tone: 0.45, u: 0 });
      break;
    }
    case 'saum': {
      circles = (g.preset ?? []).map((q, i) => ({ key: `s${i}`, dx: q.dx, dy: q.dy, r: q.r, role: 'dot', tone: 0.3, u: 1 }));
      break;
    }
  }
  return { id: g.id, cx: g.cx, cy: g.cy, R: g.R, circles, lines, family: g.family, accentRank: g.accentRank, accentAlways: g.accentAlways, threshold: g.threshold, anchor: g.anchor, layer: g.layer };
}

function groupsKey(s: Settings): string {
  const p = s.params;
  return JSON.stringify([compositionKey(s), 'gruppen', p.circlesPerGroup, p.innerRings, p.sizeSpread, p.packingGap, s.kind === 'mineral' ? [s.facets, p.facetShare] : 0]);
}

function groupContents(s: Settings, comp: Composition): GroupGeom[] {
  return memo(groupsKey(s), () => {
    // Facettenwahl hängt vom Schalter und Anteil ab: Rezept je Gruppe festlegen
    const seeds = comp.seeds.map((g) => ({ ...g }));
    if (s.kind === 'mineral') {
      const islands = seeds.filter((g) => g.recipe === 'insel' || g.recipe === 'mineral');
      for (const g of islands) g.recipe = 'insel';
      const maxR = Math.max(1, ...islands.map((g) => g.R));
      const nFacet = s.facets ? Math.round((s.params.facetShare / 100) * 4) : 0;
      [...islands].sort((a, b) => b.R - a.R || (a.id < b.id ? -1 : 1)).slice(0, nFacet).forEach((g) => {
        if (g.R > maxR * 0.45 && g.R > 22) g.recipe = 'mineral';
      });
    }
    return seeds.map((g) => buildGroup(s, g));
  });
}

/* ---------------- Stufe 3: Astsilhouetten ---------------- */

interface BranchShape {
  branch: Branch;
  skeleton: Skeleton;
  points: number[];
  minWidth: number;
  /** am Freiraum gekürzt */
  truncated: boolean;
}

function branchShapes(s: Settings, comp: Composition): BranchShape[] {
  const p = s.params;
  return memo(JSON.stringify([compositionKey(s), 'aeste', p.trunkWidth, p.fineness]), () => {
    const out: BranchShape[] = [];
    const fin = p.fineness / 100;
    for (const sk of comp.skeletons) {
      const gamma = clamp(lerp(0.32, 0.72, fin) + sk.taperShift, 0.2, 0.9);
      const minW = lerp(0.9, 0.32, fin) * Math.min(1, sk.widthScale + 0.3);
      const rootLeaves = sk.nodes.map((n) => sk.leaves[n.root] || 1);
      const width = (i: number) => {
        const n = sk.nodes[i];
        const rl = sk.leaves[n.root] || rootLeaves[i];
        const w = p.trunkWidth * sk.widthScale * (0.35 + 0.65 * sk.strengths[n.root]) * (sk.leaves[i] / rl) ** gamma;
        return Math.max(minW, w);
      };
      // Knoten, die nach einer Kürzung am Freiraum erhalten bleiben (je Ast)
      const kept = new Map<string, Set<number>>();
      for (const b of sk.branches) {
        if (b.parent) {
          const pk = kept.get(b.parent);
          if (!pk || !pk.has(b.nodes[0])) {
            kept.set(b.id, new Set());
            continue;
          }
        }
        const st = smoothBranch(sk.nodes, b, width);
        // Freiraum nach dem Glätten erneut prüfen: kleine Abweichungen nach außen schieben, größere kürzen
        let keep = st.pts.length;
        for (let i = 0; i < st.pts.length; i++) {
          const q = comp.path.nearest(st.pts[i].x, st.pts[i].y);
          const need = q.hw + st.widths[i] / 2 + 0.4;
          if (q.d >= need) continue;
          if (need - q.d > 3 || q.d < 1e-6) {
            keep = i;
            break;
          }
          const k = need / q.d;
          st.pts[i] = { x: q.fx + (st.pts[i].x - q.fx) * k, y: q.fy + (st.pts[i].y - q.fy) * k };
        }
        if (keep < 2) {
          kept.set(b.id, new Set());
          continue;
        }
        const pts = st.pts.slice(0, keep);
        const widths = st.widths.slice(0, keep);
        const shape: BranchShape = { branch: b, skeleton: sk, points: outline(pts, widths), minWidth: Math.min(...widths), truncated: keep < st.pts.length };
        // Abtastung: 4 Punkte je Knotenstrecke
        const lastNode = Math.floor((keep - 1) / 4);
        kept.set(b.id, new Set(b.nodes.slice(0, lastNode + 1)));
        out.push(shape);
      }
    }
    return out;
  });
}

/* ---------------- Szene ---------------- */

const LABELS: Record<Kind, { aeste: string; gruppen: string; hinter: string }> = {
  mineral: { aeste: 'Adern', gruppen: 'Inseln', hinter: 'Schichtlinien' },
  sonne: { aeste: 'Verbindungslinien', gruppen: 'Kreisgruppen', hinter: 'Umlaufbahnen' },
  begegnung: { aeste: 'Stämme und Äste', gruppen: 'Blüten', hinter: 'Feldlinien' },
};

export function resolvedColors(s: Settings): ResolvedColors {
  return resolveColors(resolvePalette(s.paletteId, s.customColors));
}

export function generateScene(s: Settings): Scene {
  const p = s.params;
  const comp = composition(s);
  const { W, H, path } = comp;
  const colors = resolvedColors(s);
  const groups = groupContents(s, comp);
  const commands: DrawCmd[] = [];
  const notes: string[] = [];
  const layers: LayerInfo[] = [];
  const L = LABELS[s.kind];
  const M = GEOMETRY_MARGIN;

  // exportwirksamer Ausschnitt
  const z = p.crop / 100;
  const x0 = clamp(s.focusX * W - W / (2 * z), 0, W - W / z);
  const y0 = clamp(s.focusY * H - H / (2 * z), 0, H - H / z);
  const transform = { scale: z, tx: -x0 * z, ty: -y0 * z };
  const visible = (minX: number, minY: number, maxX: number, maxY: number) =>
    maxX * z + transform.tx > -M && minX * z + transform.tx < W + M && maxY * z + transform.ty > -M && minY * z + transform.ty < H + M;

  const op = p.opacity / 100;
  const sk = p.strokeScale / 100;
  const bg = p.background / 100;
  const dark = colors.darkPaper;

  /* --- Hintergrundfläche (optional) --- */
  if (s.backdrop !== 'ohne' && p.backdropAmount > 0) {
    const fl = backdropCommands(s.backdrop, comp, colors, p.backdropAmount / 100, s.seed, s.kind)
      .filter((c) => c.kind !== 'circle' || visible(c.cx - c.r, c.cy - c.r, c.cx + c.r, c.cy + c.r));
    if (fl.length) {
      layers.push({ id: BACKDROP_LAYER, label: `Fläche · ${BACKDROPS.find((b) => b.id === s.backdrop)!.label}`, group: 'background' });
      commands.push(...fl);
    }
  }

  /* --- Hintergrund --- */
  if (s.showBackground && bg > 0) {
    layers.push({ id: 'hintergrund', label: L.hinter, group: 'background' });
    for (const b of comp.background) {
      if (b.kind === 'dot') {
        const [cx, cy, r] = b.data;
        if (!visible(cx - r, cy - r, cx + r, cy + r)) continue;
        if (path.clearance(cx, cy) < r + 0.2) continue;
        commands.push({ kind: 'circle', id: `hg-${b.id}`, layer: 'hintergrund', cx, cy, r, fill: colors.faint, fillOpacity: clamp(bg * 0.75 * b.weight, 0, 1), strokeOpacity: 0, strokeWidth: 0 });
      } else {
        const w = Math.max(0.15, 0.45 * sk);
        if (!curveClear(comp, b.data, w)) continue;
        const bb = bbox(b.data);
        if (!visible(...bb)) continue;
        if (sk <= 0) continue;
        commands.push({ kind: 'curve', id: `hg-${b.id}`, layer: 'hintergrund', points: b.data, stroke: colors.faint, strokeOpacity: clamp(bg * 0.6 * b.weight, 0, 1), strokeWidth: w });
      }
    }
  }

  /* --- Äste --- */
  const forced = new Set<string>();
  for (const g of groups) if (s.overrides[g.id]?.pinned && g.anchor) forced.add(g.anchor);
  const active = new Set<string>();
  let activeCount = 0;
  if (comp.skeletons.length) {
    for (const skel of comp.skeletons) {
      // Stümpfe: Startpunkte, deren Wachstum keine Zielpunkte erreichte, bleiben unsichtbar
      const perRoot = new Map<number, number>();
      for (const b of skel.branches) perRoot.set(b.root, (perRoot.get(b.root) ?? 0) + b.nodes.length);
      const a = activeBranches(skel.branches, p.branchAmount / 100, p.depth, forced);
      for (const b of skel.branches) if (a.has(b.id) && (perRoot.get(b.root) ?? 0) >= STUB_NODES) active.add(b.id);
    }
    const shapes = branchShapes(s, comp);
    const split = s.kind === 'begegnung';
    const seen = new Set<string>();
    for (const sh of shapes) {
      const lid = split ? `aeste-${sh.skeleton.key.toLowerCase()}` : 'aeste';
      if (!seen.has(lid)) {
        seen.add(lid);
        layers.push({ id: lid, label: split ? `${L.aeste} · Feld ${sh.skeleton.key}` : L.aeste, group: 'main' });
      }
      if (!active.has(sh.branch.id)) continue;
      const bb = bbox(sh.points, true);
      if (!visible(...bb)) continue;
      activeCount++;
      commands.push({ kind: 'polygon', id: `ast-${sh.branch.id}`, layer: lid, parent: sh.branch.parent ? `ast-${sh.branch.parent}` : undefined, points: sh.points, fill: colors.structure, fillOpacity: 1, minWidth: sh.minWidth });
    }
  }

  /* --- Verbindungslinien (Sonnenstand) --- */
  if (comp.links.length) {
    layers.push({ id: 'verbindungen', label: L.aeste, group: 'main' });
    const w0 = p.trunkWidth * 0.12 * sk;
    const fin = p.fineness / 100;
    const lineColor = dark ? colors.companion[7] : colors.companion[2];
    for (const l of comp.links) {
      if (l.threshold > p.branchAmount / 100 + 1e-9) continue;
      if (w0 <= 0) continue;
      activeCount++;
      const n = l.pts.length - 1;
      // je Strecke ein Bézierstück der gemeinsamen Kurve, Breite verjüngt zu den Enden
      const full = catmullBezier(l.pts);
      for (let e = 0; e < n; e++) {
        const pts = [full[e * 6], full[e * 6 + 1], ...full.slice(2 + e * 6, 8 + e * 6)];
        const t = n > 1 ? Math.abs((2 * e) / (n - 1) - 1) : 0;
        const w = w0 * (1 - 0.75 * fin * t);
        if (!curveClear(comp, pts, w)) continue;
        if (!visible(...bbox(pts))) continue;
        commands.push({ kind: 'curve', id: `${l.id}-e${e}`, layer: 'verbindungen', parent: l.id, points: pts, stroke: lineColor, strokeOpacity: clamp(op * 0.9, 0, 1), strokeWidth: w });
      }
    }
  }

  /* --- Kreisgruppen, Facetten, Saum --- */
  const split = s.kind === 'begegnung';
  const gl = (g: GroupGeom) => (g.layer === 'saum' ? 'saum' : split ? (g.id.startsWith('B-') || g.id.endsWith('-b') ? 'gruppen-b' : 'gruppen-a') : 'gruppen');
  const groupLayerIds = split ? ['gruppen-a', 'gruppen-b'] : ['gruppen'];
  for (const id of groupLayerIds) layers.push({ id, label: split ? `${L.gruppen} · Feld ${id.slice(-1).toUpperCase()}` : L.gruppen, group: 'main' });
  if (s.kind === 'mineral') layers.push({ id: 'facetten', label: 'Facetten', group: 'main' });
  layers.push({ id: 'saum', label: 'Saum an der Bahn', group: 'main' });

  const amount = p.bloomAmount / 100;
  const accentCut = p.accentShare / 100;
  const accentOrder = groups.filter((g) => g.layer === 'gruppen').sort((a, b) => a.accentRank - b.accentRank || (a.id < b.id ? -1 : 1));
  const accentSet = new Set(accentOrder.slice(0, Math.round(accentOrder.length * accentCut)).map((g) => g.id));
  const size = p.size / 100;
  const share = p.outlineShare / 100;
  let groupCount = 0;
  let circleCount = commands.filter((c) => c.kind === 'circle').length;
  let limited = 0;
  const infos: GroupInfo[] = [];
  const facetCmds: DrawCmd[] = [];
  const saumCmds: DrawCmd[] = [];
  const groupCmds: Record<string, DrawCmd[]> = { gruppen: [], 'gruppen-a': [], 'gruppen-b': [] };

  for (const g of groups) {
    const ov = s.overrides[g.id] ?? {};
    if (ov.hidden) continue;
    const isSaum = g.layer === 'saum';
    // Blütenmenge 0: auch der Saum entfällt – es bleiben nur Grundformen
    if (isSaum && amount <= 0) continue;
    if (!isSaum) {
      const on = ov.pinned || g.threshold <= amount + 1e-9;
      if (!on) continue;
      if (g.anchor && !active.has(g.anchor)) continue;
    }
    const sc = (isSaum ? 1 : size) * (ov.scale ?? 1);
    const R = g.R * sc;
    if (!visible(g.cx - R, g.cy - R, g.cx + R, g.cy + R)) continue;
    groupCount += isSaum ? 0 : 1;
    if (circleCount + g.circles.length > MAX_CIRCLES) {
      throw new BudgetError(
        `Diese Einstellung ergäbe mehr als ${MAX_CIRCLES.toLocaleString('de-DE')} Kreise. Es wird nichts weggelassen; das letzte gültige Bild bleibt stehen.`,
        ['Kreise pro Gruppe', 'Innenringe', s.kind === 'sonne' ? 'Kreisgruppen' : 'Blütenmenge', 'Randverdichtung'],
      );
    }
    const accent = g.accentAlways || accentSet.has(g.id);
    const ramp = accent ? colors.accent : g.family === 'main' ? colors.main : colors.companion;
    let gLimited = 0;
    let outerScale = 1;
    const target = isSaum ? saumCmds : groupCmds[gl(g)];
    for (const c of g.circles) {
      const cx = g.cx + c.dx * sc;
      const cy = g.cy + c.dy * sc;
      let r = c.r * sc;
      const style = circleStyle(c, ramp, colors, { op, sk, share, dark, accent });
      const half = style.stroke ? style.strokeWidth / 2 : 0;
      const avail = path.clearance(cx, cy) - half - 0.3;
      if (r > avail) {
        gLimited++;
        if (avail < 0.35) continue;
        if (c.role === 'outer') outerScale = avail / r;
        r = avail;
      }
      if (!visible(cx - r, cy - r, cx + r, cy + r)) continue;
      const cmd: CircleCmd = { kind: 'circle', id: `${g.id}-${c.key}`, layer: isSaum ? 'saum' : gl(g), parent: g.id, cx, cy, r, ...style };
      target.push(cmd);
      circleCount++;
    }
    limited += gLimited;
    if (g.lines.length && sk > 0) {
      const w = 0.4 * sk;
      g.lines.forEach((ln) => {
        const f = sc * outerScale * 0.985;
        const x1 = g.cx + ln.x1 * f, y1 = g.cy + ln.y1 * f, x2 = g.cx + ln.x2 * f, y2 = g.cy + ln.y2 * f;
        if (!path.segmentClear(x1, y1, x2, y2, w / 2 + 0.3)) return;
        facetCmds.push({ kind: 'line', id: `${g.id}-${ln.key}`, layer: 'facetten', parent: g.id, x1, y1, x2, y2, stroke: colors.structure, strokeOpacity: clamp(op * 0.85, 0, 1), strokeWidth: w });
      });
    }
    if (!isSaum) infos.push({ id: g.id, cx: g.cx, cy: g.cy, r: R, limited: gLimited, pinned: !!ov.pinned, scale: ov.scale ?? 1, overlaps: [] });
  }
  for (const id of groupLayerIds) commands.push(...groupCmds[id]);
  commands.push(...facetCmds, ...saumCmds);

  // Überschneidungen manuell skalierter oder fixierter Gruppen
  for (const gi of infos) {
    if (gi.scale === 1 && !gi.pinned) continue;
    for (const o of infos) {
      if (o === gi) continue;
      if (Math.hypot(o.cx - gi.cx, o.cy - gi.cy) < (o.r + gi.r) * 0.92) gi.overlaps.push(o.id);
      if (gi.overlaps.length >= 6) break;
    }
  }

  let visibleCircles = 0;
  for (const c of commands) {
    if (c.kind !== 'circle') continue;
    if ((c.fill && c.fillOpacity > 0) || (c.stroke && c.strokeOpacity > 0 && c.strokeWidth > 0)) visibleCircles++;
  }
  if (limited > 0) notes.push(`${limited.toLocaleString('de-DE')} Kreise reichten in die freie Bahn und wurden dort begrenzt (verkleinert oder weggelassen). Andere Kreise wurden nicht verschoben.`);
  if (p.bloomAmount === 0) notes.push(`${s.kind === 'sonne' ? 'Kreisgruppen' : s.kind === 'mineral' ? 'Inselmenge' : 'Blütenmenge'} 0 %: Es werden keine dekorativen Kreisgruppen gezeichnet.`);
  else if (groupCount > 0 && visibleCircles === 0) notes.push('Keine Kreise sichtbar: Deckkraft oder Strichstärke steht auf 0 %.');

  const handles: Scene['guides']['handles'] = [];
  const a = comp.anchors;
  a.path.forEach((q, i) => handles.push({ role: 'bahn', index: i, x: (q.x + comp.pathOffset.x) * W, y: (q.y + comp.pathOffset.y) * H }));
  a.starts.forEach((q, i) => handles.push({ role: 'start', index: i, x: q.x * W, y: q.y * H }));
  a.startsB.forEach((q, i) => handles.push({ role: 'startB', index: i, x: q.x * W, y: q.y * H }));
  if (a.center) handles.push({ role: 'zentrum', index: 0, x: a.center.x * W, y: a.center.y * H });
  handles.push({ role: 'schwerpunkt', index: 0, x: a.emphasis.x * W, y: a.emphasis.y * H });

  return {
    version: SCENE_VERSION,
    generator: GENERATOR_ID,
    kind: s.kind,
    viewport: { width: W, height: H },
    paper: colors.paper,
    transform,
    layers,
    commands,
    stats: { activeBranches: activeCount, groups: groupCount, circles: circleCount, visibleCircles, limitedCircles: limited },
    groups: infos,
    guides: {
      path: pathGuide(path), handles, pathOffset: { ...comp.pathOffset },
      manual: { bahn: !!s.path, start: !!s.starts, startB: !!s.startsB, zentrum: !!s.center, schwerpunkt: !!s.emphasis },
    },
    notes,
  };
}

/* ---------------- Stil ---------------- */

function circleStyle(c: GCircle, ramp: string[], colors: ResolvedColors, o: { op: number; sk: number; share: number; dark: boolean; accent: boolean }) {
  const idx = clamp(Math.round(2 + c.tone * 6), 1, 9);
  const deeper = (i: number) => ramp[clamp(o.dark ? i + 2 : i - 2, 0, 10)];
  let hollow = false;
  if (c.role === 'ring' || c.role === 'inner') hollow = true;
  else if (c.role === 'outer') hollow = c.u < 0.5;
  else if (c.role !== 'seed') hollow = c.u < o.share * (c.role === 'body' ? 1.25 : c.role === 'dot' ? 0.45 : 1);
  const sw = (0.3 + 0.022 * c.r) * o.sk * (c.role === 'inner' ? 0.7 : c.role === 'outer' ? 0.8 : 1);
  if (c.role === 'outer') {
    return hollow
      ? { fill: undefined, fillOpacity: 0, stroke: colors.structure, strokeOpacity: clamp(o.op * 0.55, 0, 1), strokeWidth: sw }
      : { fill: ramp[o.dark ? 3 : 9], fillOpacity: clamp(o.op * 0.45, 0, 1), stroke: colors.structure, strokeOpacity: clamp(o.op * 0.7, 0, 1), strokeWidth: sw };
  }
  if (hollow) {
    return { fill: undefined, fillOpacity: 0, stroke: deeper(idx), strokeOpacity: clamp(o.op * 0.95, 0, 1), strokeWidth: sw };
  }
  const roleK = c.role === 'body' ? 0.85 : c.role === 'seed' ? 1 : c.role === 'dot' ? 1 : 0.8;
  const fillOpacity = clamp(o.op * (0.5 + 0.45 * (1 - c.tone)) * roleK * (o.accent ? 1.1 : 1), 0, 0.96);
  const fill = c.role === 'seed' ? deeper(idx) : ramp[idx];
  const edge = c.role !== 'seed' && c.role !== 'dot' && c.u > 0.62 && sw > 0;
  return edge
    ? { fill, fillOpacity, stroke: deeper(idx), strokeOpacity: clamp(o.op * 0.8, 0, 1), strokeWidth: sw * 0.8 }
    : { fill, fillOpacity, stroke: undefined, strokeOpacity: 0, strokeWidth: 0 };
}

/* ---------------- Hilfen ---------------- */

function bbox(pts: number[], flat = false): [number, number, number, number] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  void flat;
  return [minX, minY, maxX, maxY];
}

function curveClear(comp: Composition, bz: number[], w: number): boolean {
  const { pts } = sampleBezier(bz, 8);
  for (const q of pts) if (comp.path.clearance(q.x, q.y) < w / 2 + 0.3) return false;
  return true;
}

export type { GroupGeom };
