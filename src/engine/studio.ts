import { clamp, soft, stream, unit } from './random';
import { buildField, compositionSpec, fieldExclusion, type CompositionSpec, type Field } from './composition';
import { activeSet, branchOutline, BudgetError, growTree, type Branch, type Root } from './skeleton';
import { bloomShape, bloomUpperBound, buildCandidates, type Candidate } from './blossoms';
import { makeCustomPalette, PALETTES, studioColors, type PaletteDef, type StudioColors } from './palettes';
import { mixOklab } from './color';
import { ASPECTS, cropWindowFor, IDENTITY_PLACEMENT, viewportFor, type PlantSettings, type StudioSettings } from './params';
import type { CircleCmd, DrawCmd, LayerId, LayerInfo, PolygonCmd, Scene } from './scene';
import { SCENE_VERSION } from './scene';

export const STUDIO_GENERATOR = 'floralia-studio-1';
export const MAX_CIRCLES = 400000;
/** Geometrie wird bis zu diesem Abstand außerhalb des Bildes erzeugt (Beschnitt bis 10 mm). */
export const GEOMETRY_MARGIN = 130;

export { BudgetError };

interface Frame {
  width: number;
  height: number;
  /** Versatz des sichtbaren Fensters im Kompositionsrahmen (nur Beschnittmodus) */
  ox: number;
  oy: number;
  viewport: { width: number; height: number };
}

export function frameFor(s: StudioSettings): Frame {
  if (s.compose === 'beschnitt' && s.aspect !== '4:3') {
    const w = cropWindowFor(s.aspect, s.focusX, s.focusY);
    return { width: 1200, height: 900, ox: w.x, oy: w.y, viewport: { width: w.width, height: w.height } };
  }
  const vp = viewportFor(s.aspect);
  return { width: vp.width, height: vp.height, ox: 0, oy: 0, viewport: vp };
}

export function resolvePalette(s: Pick<StudioSettings, 'paletteId' | 'customColors'>): PaletteDef {
  if (s.paletteId === 'custom') return makeCustomPalette(s.customColors);
  return PALETTES.find((p) => p.id === s.paletteId) ?? PALETTES[0];
}

/* ---------------- Cache nach Abhängigkeiten ---------------- */

interface MainGeometry {
  spec: CompositionSpec;
  field: Field;
  branches: Branch[];
  candidates: Candidate[];
}
const cache = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const v = make();
  cache.set(key, v);
  if (cache.size > 64) cache.delete(cache.keys().next().value as string);
  return v;
}

function mainGeometry(s: StudioSettings, frame: Frame): MainGeometry {
  const p = s.params;
  const ratio = frame.width / frame.height;
  const skKey = JSON.stringify(['main', s.seed, s.variant, frame.width, frame.height, p.depth, p.spread, p.irregularity, p.fineness, p.trunkWidth]);
  const sk = memo(skKey, () => {
    const spec = compositionSpec(s.seed, s.variant, ratio);
    const r = stream(s.seed, 'haupt', 'stamm');
    const roots: Root[] = [
      {
        id: 'b0', gen: 0, x: spec.trunkU * frame.width, y: frame.height + 24, angle: -Math.PI / 2 + spec.lean,
        length: frame.height * (0.46 + 0.1 * r()), width: p.trunkWidth * 1.3, segments: [5, 10], threshold: -1, family: 0,
      },
      ...spec.edgeRoots.map((e, i): Root => ({
        id: `e${i}`, gen: 1, x: e.u * frame.width, y: e.v * frame.height, angle: e.angle + soft(r) * 0.1,
        length: e.length * frame.width * (0.9 + 0.2 * r()), width: Math.max(0.6, p.trunkWidth * e.width),
        segments: [4, 8], threshold: 0.04 + 0.22 * r(), family: r() < 0.6 ? 0 : 1,
      })),
    ];
    const branches = growTree(
      {
        seed: s.seed, key: 'haupt', width: frame.width, height: frame.height, maxDepth: p.depth, spread: p.spread,
        irregularity: p.irregularity / 100, fineness: p.fineness / 100, regions: spec.regions, hangingShare: spec.hangingShare,
        attract: 0.065, minLength: 7, mainBranches: [4, 6], mainLength: [0.34, 0.56],
      },
      roots,
    );
    return { spec, branches };
  });
  return memo(skKey + '|' + p.freeSpace, () => {
    const field = buildField(s.seed, sk.spec, frame.width, frame.height, p.freeSpace / 100);
    const candidates = buildCandidates(s.seed, 'haupt', sk.branches, field, GEOMETRY_MARGIN * 0.6);
    return { spec: sk.spec, field, branches: sk.branches, candidates };
  });
}

function backgroundTrees(s: StudioSettings, frame: Frame, kind: 'silhouette' | 'rauch', spec: CompositionSpec): Branch[] {
  const key = JSON.stringify(['bg', kind, s.seed, s.variant, frame.width, frame.height]);
  return memo(key, () => {
    const r = stream(s.seed, kind, 'wurzeln');
    const W = frame.width;
    const H = frame.height;
    const sil = kind === 'silhouette';
    const us = sil ? [0.14 + 0.08 * r(), 0.58 + 0.1 * r(), 0.9 + 0.06 * r()] : [0.27 + 0.08 * r(), 0.72 + 0.1 * r(), 0.05 + 0.06 * r()];
    const roots: Root[] = us.map((u, i) => ({
      id: `${kind[0]}${i}`, gen: 0, x: u * W, y: H + 30, angle: -Math.PI / 2 + soft(r) * 0.35,
      length: H * (sil ? 0.4 + 0.15 * r() : 0.3 + 0.18 * r()), width: sil ? 9 + 6 * r() : 2 + 1.2 * r(),
      segments: [5, 8], threshold: -1, family: 0,
    }));
    const regions = spec.regions.map((g, i) => ({ ...g, u: clamp(g.u + (unit(s.seed, kind, 'reg', i) - 0.5) * 0.3, 0, 1), v: g.v + (sil ? 0.06 : 0.12), ru: g.ru * 1.2, rv: g.rv * 1.2 }));
    return growTree(
      {
        seed: s.seed, key: kind, width: W, height: H, maxDepth: sil ? 3 : 4, spread: sil ? 38 : 50,
        irregularity: 0.35, fineness: sil ? 0.2 : 0.5, regions, hangingShare: 0.1, attract: 0.12, minLength: 10,
        mainBranches: [2, 4], mainLength: sil ? [0.35, 0.5] : [0.25, 0.42],
      },
      roots,
    );
  });
}

/* ---------------- Szene ---------------- */

export function generateStudio(s: StudioSettings): Scene {
  const p = s.params;
  const frame = frameFor(s);
  const { width: W, height: H } = frame.viewport;
  const palette = resolvePalette(s);
  const colors: StudioColors = studioColors(palette);
  const geo = mainGeometry(s, frame);
  const commands: DrawCmd[] = [];
  const notes: string[] = [];

  // Exportwirksamer Bildausschnitt: Zoom um ein verschiebbares Zentrum
  const z = p.crop / 100;
  const x0 = clamp(s.focusX * W - W / (2 * z), 0, W - W / z);
  const y0 = clamp(s.focusY * H - H / (2 * z), 0, H - H / z);
  const transform = { scale: z, tx: -x0 * z, ty: -y0 * z };
  // Kompositionsrahmen → Szenenkoordinaten (Beschnittmodus verschiebt nur)
  const ox = frame.ox;
  const oy = frame.oy;
  const M = GEOMETRY_MARGIN;
  // Platzierung der Pflanze (Versatz, Größe um die Mitte der Unterkante, Spiegelung) – vor dem Culling
  const pl = s.placement ?? IDENTITY_PLACEMENT;
  const ident = pl.offsetX === 0 && pl.scale === 1 && !pl.mirror;
  const pS = pl.scale;
  const mir = pl.mirror ? -1 : 1;
  const PX = (x: number) => (ident ? x : W / 2 + (x - W / 2) * pS * mir + pl.offsetX * W);
  const PY = (y: number) => (ident ? y : H + (y - H) * pS);
  const visibleCircle = (cx: number, cy: number, r: number) => {
    const X = PX(cx) * z + transform.tx;
    const Y = PY(cy) * z + transform.ty;
    const R = r * pS * z;
    return X + R > -M && X - R < W + M && Y + R > -M && Y - R < H + M;
  };
  const visibleBox = (pts: number[]) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      const X = PX(pts[i]) * z + transform.tx;
      const Y = PY(pts[i + 1]) * z + transform.ty;
      if (X < minX) minX = X; if (X > maxX) maxX = X; if (Y < minY) minY = Y; if (Y > maxY) maxY = Y;
    }
    return maxX > -M && minX < W + M && maxY > -M && minY < H + M;
  };
  const shift = (pts: number[]) => pts.map((v, i) => (i % 2 ? v - oy : v - ox));

  const pushBranch = (b: Branch, layer: LayerId, prefix: string, fill: string, opacity: number) => {
    const poly = shift(branchOutline(b.pts, b.widths));
    if (!visibleBox(poly)) return;
    const cmd: PolygonCmd = {
      kind: 'polygon', id: `${prefix}${b.id}`, layer, parent: b.parent ? `${prefix}${b.parent}` : undefined,
      points: poly, fill, fillOpacity: opacity, minWidth: Math.min(...b.widths),
    };
    commands.push(cmd);
  };

  const bg = p.background / 100;
  const layers: LayerInfo[] = [];

  /* --- 1. helle Silhouetten --- */
  if (s.showSilhouette && bg > 0) {
    layers.push({ id: 'silhouette', label: 'Helle Baumsilhouetten', group: 'background' });
    const trees = backgroundTrees(s, frame, 'silhouette', geo.spec);
    for (const b of trees) pushBranch(b, 'silhouette', 'sil-', colors.silhouette, clamp(bg * 0.75, 0, 1));
    for (const b of trees) {
      if (b.gen === 0) continue;
      const tip = { x: b.pts[2 * b.tipIndex] - ox, y: b.pts[2 * b.tipIndex + 1] - oy };
      if (unit(s.seed, 'silhouette', 'aktiv', b.id) > 0.8) continue;
      const g = stream(s.seed, 'silhouette', 'bluete', b.id);
      const R = 30 + 70 * g() ** 1.5;
      let a = g() * Math.PI * 2;
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        a += 2.39996 + soft(g) * 0.3;
        const d = R * (0.12 + 0.5 * (1 - t)) * (0.7 + 0.5 * g());
        const rr = R * (0.1 + 0.5 * (1 - t)) * (0.7 + 0.5 * g());
        const cx = tip.x + Math.cos(a) * d;
        const cy = tip.y + Math.sin(a) * d;
        if (!visibleCircle(cx, cy, rr)) continue;
        commands.push({
          kind: 'circle', id: `sil-bluete-${b.id}-k${i}`, layer: 'silhouette', parent: `sil-bluete-${b.id}`, cx, cy, r: rr,
          fill: colors.silhouette, fillOpacity: clamp(bg * (0.3 + 0.35 * g()), 0, 1), strokeOpacity: 0, strokeWidth: 0,
        });
      }
    }
  }

  /* --- 2. rauchige, monochrome Vegetation mit zarten Ringen --- */
  const smokeF = 0.25 + 1.25 * (p.smoke / 100);
  if (s.showSmoke && bg > 0) {
    layers.push({ id: 'smoke', label: 'Rauchgraue Vegetation', group: 'background' });
    const trees = backgroundTrees(s, frame, 'rauch', geo.spec);
    const branchColor = mixOklab(colors.smokeRing, colors.paper, 0.15);
    for (const b of trees) pushBranch(b, 'smoke', 'rauch-', branchColor, clamp(bg * 0.38, 0, 1));
    for (const b of trees) {
      if (b.gen === 0) continue;
      const anchors: [number, number, string][] = [[b.pts[2 * b.tipIndex], b.pts[2 * b.tipIndex + 1], 't']];
      if (unit(s.seed, 'rauch', 'knoten', b.id) < 0.4) {
        const k = Math.max(1, Math.floor(b.tipIndex / 2));
        anchors.push([b.pts[2 * k], b.pts[2 * k + 1], 'n']);
      }
      for (const [ax, ay, tag] of anchors) {
        const bid = `rauch-${b.id}-${tag}`;
        if (unit(s.seed, 'rauch', 'aktiv', bid) > 0.75) continue;
        const g = stream(s.seed, 'rauch', 'gruppe', bid);
        // auch die Rauchgruppen respektieren die Freifläche (nur Deckkraft, keine Geometrie)
        const calm = 1 - 0.7 * (p.freeSpace / 100) * fieldExclusion(geo.field, ax, ay);
        const R = 10 + 48 * g() ** 1.6;
        const shape = bloomShape(s.seed, 'rauch', bid, R, g() * 6.28, 8 + Math.floor(g() * 6), 1, 2);
        for (const c of shape.circles) {
          const cx = ax - ox + c.dx;
          const cy = ay - oy + c.dy;
          if (!visibleCircle(cx, cy, c.r)) continue;
          const tone = clamp(0.35 + 0.35 * c.fillU, 0, 1);
          const cmd: CircleCmd = {
            kind: 'circle', id: `${bid}-${c.id}`, layer: 'smoke', parent: bid, cx, cy, r: c.r,
            fill: c.hollowU < 0.25 ? undefined : mixOklab(colors.smoke, colors.paper, 1 - tone),
            fillOpacity: clamp(bg * 0.27 * smokeF * (0.35 + 0.65 * c.fillU) * calm, 0, 1),
            strokeOpacity: 0, strokeWidth: 0,
          };
          if (c.strokeU < 0.55 || !cmd.fill) {
            cmd.stroke = colors.smokeRing;
            cmd.strokeWidth = 0.3 + c.r * 0.02 * c.widthU;
            cmd.strokeOpacity = clamp(bg * 0.5 * smokeF * (0.3 + 0.7 * c.ringU), 0, 1);
          }
          commands.push(cmd);
        }
      }
    }
  }

  /* --- 3. dunkles Hauptgerüst --- */
  layers.push({ id: 'branches', label: 'Hauptbaum', group: 'main' });
  const active = activeSet(geo.branches, p.branchAmount / 100);
  let activeBranches = 0;
  for (const b of geo.branches) {
    if (!active.has(b.id)) continue;
    activeBranches++;
    pushBranch(b, 'branches', 'ast-', colors.ink, 1);
  }

  /* --- 4. farbige Blütengruppen --- */
  layers.push({ id: 'blossoms', label: 'Blüten', group: 'main' });
  const amount = p.bloomAmount / 100;
  const blooms = geo.candidates
    .filter((c) => c.threshold < amount && active.has(c.branch))
    .map((c) => {
      const R = 20 * (c.rNom / 20) ** (p.sizeSpread / 100);
      return { c, R };
    })
    .sort((a, b) => b.R - a.R || (a.c.id < b.c.id ? -1 : 1));

  const scale = p.bloomSize / 100;
  const op = p.opacity / 100;
  const share = p.outlineShare / 100;
  const strokeK = p.strokeScale / 100;
  const nFor = (c: Candidate, R: number) => {
    const v = 0.72 + 0.56 * unit(s.seed, 'haupt', 'anzahl', c.id);
    return Math.max(3, Math.round(p.circlesPerBloom * v * clamp(0.35 + R / 40, 0.35, 1)));
  };
  // Budget vorab prüfen
  let bound = 0;
  for (const { c, R } of blooms) bound += bloomUpperBound(nFor(c, R), p.nesting);
  let circleCount = commands.filter((c) => c.kind === 'circle').length;
  if (bound + circleCount > MAX_CIRCLES) {
    let exact = 0;
    for (const { c, R } of blooms) exact += bloomShape(s.seed, 'haupt', c.id, R, c.theta, nFor(c, R), p.nesting, 1.2).circles.length;
    if (exact + circleCount > MAX_CIRCLES) {
      throw new BudgetError(
        `Diese Einstellung ergäbe ${(exact + circleCount).toLocaleString('de-DE')} Kreise (Grenze ${MAX_CIRCLES.toLocaleString('de-DE')}). ` +
          'Bitte Verschachtelung, Kreise je Hauptblüte oder Blütenmenge verringern.',
      );
    }
  }

  let mainBlossoms = 0;
  for (const { c, R } of blooms) {
    mainBlossoms++;
    const shape = bloomShape(s.seed, 'haupt', c.id, R, c.theta, nFor(c, R), p.nesting, 1.2);
    const bid = `bluete-${c.id}`;
    const ramp = colors.ramps[c.family];
    const rings = colors.rings[c.family];
    const ax = c.x - ox;
    const ay = c.y - oy;
    for (const k of shape.circles) {
      const cx = ax + k.dx * scale;
      const cy = ay + k.dy * scale;
      const r = k.r * scale;
      if (!visibleCircle(cx, cy, r)) continue;
      const hollow = k.hollowU < share;
      const tone = clamp(Math.round(c.tone + k.toneOffset), 0, 10);
      const cmd: CircleCmd = {
        kind: 'circle', id: `${bid}-${k.id}`, layer: 'blossoms', parent: bid, cx, cy, r,
        fill: hollow ? undefined : ramp[tone],
        fillOpacity: hollow ? 0 : clamp(op * (0.22 + 0.58 * k.fillU) * (k.core ? 1.5 : 1) * (1 + 0.08 * k.level), 0, 0.97),
        strokeOpacity: 0, strokeWidth: 0,
      };
      const sw = (0.28 + r * 0.035 * (0.3 + k.widthU)) * strokeK;
      if ((hollow || k.strokeU < 0.5) && sw > 0) {
        cmd.stroke = k.ringU < 0.32 ? rings[Math.floor((k.ringU / 0.32) * rings.length) % rings.length] : ramp[clamp(tone - 3, 0, 10)];
        cmd.strokeWidth = sw;
        cmd.strokeOpacity = clamp(op * (0.35 + 0.75 * k.strokeU) * (hollow ? 1.15 : 1), 0, 1);
      }
      commands.push(cmd);
    }
  }

  /* --- 5. feine Vordergrundzweige und kleine Akzente, am Gerüst verankert --- */
  layers.push({ id: 'foreground', label: 'Vordergrundzweige und Akzente', group: 'main' });
  for (const b of geo.branches) {
    if (b.gen < 2 || !active.has(b.id)) continue;
    if (unit(s.seed, 'vorne', 'wahl', b.id) > 0.1) continue;
    const g = stream(s.seed, 'vorne', 'zweig', b.id);
    const k = 1 + Math.floor(g() * Math.max(1, b.tipIndex - 1));
    const sx = b.pts[2 * k];
    const sy = b.pts[2 * k + 1];
    const dirx = b.pts[2 * k + 2] - b.pts[2 * k - 2];
    const diry = b.pts[2 * k + 3] - b.pts[2 * k - 1];
    let theta = Math.atan2(diry, dirx) + (g() < 0.5 ? -1 : 1) * (0.5 + 0.7 * g());
    const pts = [sx, sy];
    const n = 3 + Math.floor(g() * 3);
    let x = sx;
    let y = sy;
    for (let i = 0; i < n; i++) {
      theta += soft(g) * 0.5;
      const seg = 5 + 8 * g();
      x += Math.cos(theta) * seg;
      y += Math.sin(theta) * seg;
      pts.push(x, y);
    }
    const w0 = Math.min(b.widths[k] * 0.8, 0.6 + 0.4 * g());
    const widths = pts.filter((_, i) => i % 2 === 0).map((_, i) => Math.max(0.2, w0 * (1 - (0.7 * i) / n)));
    const twig: Branch = { ...b, id: `${b.id}-z`, parent: b.id, pts, widths, tipIndex: n, children: [] };
    pushBranch(twig, 'foreground', 'vorne-', colors.ink, 1);
    // kleiner, tief gesättigter Akzent am Zweigende
    const aid = `akzent-${b.id}`;
    if (unit(s.seed, 'vorne', 'akzent', b.id) >= amount) continue;
    const shape = bloomShape(s.seed, 'vorne', aid, 4 + 6 * g(), theta, 4 + Math.floor(g() * 4), 0, 1);
    for (const c of shape.circles) {
      const cx = x - ox + c.dx * scale;
      const cy = y - oy + c.dy * scale;
      const r = c.r * scale;
      if (!visibleCircle(cx, cy, r)) continue;
      const ramp = colors.ramps[2];
      const cmd: CircleCmd = {
        kind: 'circle', id: `${aid}-${c.id}`, layer: 'foreground', parent: aid, cx, cy, r,
        fill: ramp[clamp(Math.round(2 + c.toneOffset), 0, 6)], fillOpacity: clamp(op * (0.55 + 0.4 * c.fillU), 0, 0.97),
        strokeOpacity: 0, strokeWidth: 0,
      };
      const sw = (0.25 + r * 0.04) * strokeK;
      if (c.strokeU < 0.4 && sw > 0) {
        cmd.stroke = colors.ink;
        cmd.strokeWidth = sw;
        cmd.strokeOpacity = clamp(op * 0.9, 0, 1);
      }
      commands.push(cmd);
    }
  }

  if (!ident) {
    for (const c of commands) {
      if (c.kind === 'circle') {
        c.cx = PX(c.cx); c.cy = PY(c.cy); c.r *= pS; c.strokeWidth *= pS;
      } else if (c.kind === 'polygon') {
        c.points = c.points.map((v, i) => (i % 2 ? PY(v) : PX(v)));
        c.minWidth *= pS;
      }
    }
  }

  circleCount = 0;
  let visibleCircles = 0;
  let mainVisible = 0;
  for (const c of commands) {
    if (c.kind !== 'circle') continue;
    circleCount++;
    const vis = (c.fill && c.fillOpacity > 0) || (c.stroke && c.strokeOpacity > 0 && c.strokeWidth > 0);
    if (vis) {
      visibleCircles++;
      if (c.layer === 'blossoms') mainVisible++;
    }
  }
  if (p.bloomAmount === 0) notes.push('Blütenmenge 0 %: Es werden keine Vordergrundblüten gezeichnet.');
  else if (mainBlossoms > 0 && mainVisible === 0) {
    if (p.outlineShare >= 100 && p.strokeScale === 0) {
      notes.push('Keine Blüten sichtbar: Alle Vordergrundkreise sind reine Konturen (100 %), die Konturstärke ist aber 0 %. Erhöhe die Konturstärke oder verringere „Reine Konturen“.');
    } else if (p.opacity === 0) {
      notes.push('Keine Blüten sichtbar: Die Deckkraft der Vordergrundblüten ist 0 %.');
    }
  } else if (mainBlossoms === 0 && p.bloomAmount > 0) {
    notes.push('An den aktiven Ästen liegen bei dieser Blütenmenge noch keine Blüten. Erhöhe Astmenge oder Blütenmenge.');
  }

  return {
    version: SCENE_VERSION,
    generator: STUDIO_GENERATOR,
    mode: 'studio',
    viewport: { width: W, height: H },
    paper: colors.paper,
    transform,
    layers,
    commands,
    stats: { activeBranches, mainBlossoms, circles: circleCount, visibleCircles },
    notes,
  };
}

/** Nur für Tests und Diagnose: aktivierte Äste mit Geometrie. */
export function debugMainGeometry(s: StudioSettings) {
  const frame = frameFor(s);
  return mainGeometry(s, frame);
}

export const aspectRatioOf = (a: StudioSettings['aspect']) => ASPECTS.find((x) => x.id === a)!.ratio;

/* ---------------- Mehrere Pflanzen ---------------- */

const CANVAS_PARAM = 'crop' as const;

/** Pflanze 1 und weitere Pflanzen als einheitliche Liste in Zeichenreihenfolge (letzte = vorne). */
export function getPlants(s: StudioSettings): PlantSettings[] {
  const first: PlantSettings = {
    id: s.plantId ?? 1, seed: s.seed, variant: s.variant, showSilhouette: s.showSilhouette, showSmoke: s.showSmoke,
    params: s.params, placement: s.placement ?? IDENTITY_PLACEMENT, hidden: s.hidden ?? false,
  };
  return [first, ...(s.plants ?? [])];
}

/** Schreibt eine (umsortierte oder geänderte) Pflanzenliste zurück; Leinwandfelder bleiben unberührt. */
export function setPlants(s: StudioSettings, list: PlantSettings[]): StudioSettings {
  const [first, ...rest] = list;
  const next: StudioSettings = {
    ...s,
    plantId: first.id, seed: first.seed, variant: first.variant, showSilhouette: first.showSilhouette, showSmoke: first.showSmoke,
    params: { ...first.params, [CANVAS_PARAM]: s.params[CANVAS_PARAM] },
    placement: first.placement, hidden: first.hidden,
    plants: rest.map((p) => ({ ...p, params: { ...p.params, [CANVAS_PARAM]: s.params[CANVAS_PARAM] } })),
  };
  if (!rest.length) delete next.plants;
  return next;
}

/** Wirksame Einstellungen einer Pflanze: Leinwandfelder aus s, Pflanzenfelder aus der Liste. */
export function plantSettings(s: StudioSettings, plant: PlantSettings): StudioSettings {
  return {
    seed: plant.seed, variant: plant.variant, showSilhouette: plant.showSilhouette, showSmoke: plant.showSmoke,
    params: { ...plant.params, [CANVAS_PARAM]: s.params[CANVAS_PARAM] },
    placement: plant.placement, plantId: plant.id,
    paletteId: s.paletteId, customColors: s.customColors, aspect: s.aspect, compose: s.compose, focusX: s.focusX, focusY: s.focusY,
  };
}

const prefixId = (pre: string, id: string) => pre + id;

/**
 * Leinwand mit mehreren Pflanzen: jede Pflanze wird vollständig (mit ihren
 * eigenen Hintergrund- und Vordergrundebenen) erzeugt und in Listenreihenfolge
 * übereinandergelegt – die letzte Pflanze liegt vorne. Eine einzelne,
 * unveränderte Pflanze ergibt exakt die bisherige Szene.
 */
export function generateComposite(s: StudioSettings): Scene {
  const plants = getPlants(s);
  if (plants.length === 1 && !plants[0].hidden) return generateStudio({ ...s, plants: undefined });
  const scenes: { plant: PlantSettings; scene: Scene }[] = [];
  for (const plant of plants) {
    if (plant.hidden) continue;
    scenes.push({ plant, scene: generateStudio(plantSettings(s, plant)) });
  }
  const base = scenes[0]?.scene ?? generateStudio({ ...plantSettings(s, plants[0]), placement: undefined });
  const layers: LayerInfo[] = [];
  const commands: DrawCmd[] = [];
  const stats = { activeBranches: 0, mainBlossoms: 0, circles: 0, visibleCircles: 0 };
  const notes = new Set<string>();
  const single = plants.length === 1;
  scenes.forEach(({ plant, scene }, idx) => {
    const pre = plant.id === 1 ? '' : `p${plant.id}-`;
    const name = `Pflanze ${plants.indexOf(plant) + 1}`;
    for (const l of scene.layers) {
      layers.push({ ...l, id: single ? l.id : (`p${plant.id}-${l.id}` as LayerId), label: single ? l.label : `${name} · ${l.label}` });
    }
    for (const c of scene.commands) {
      const layer = single ? c.layer : (`p${plant.id}-${c.layer}` as LayerId);
      commands.push({ ...c, id: prefixId(pre, c.id), parent: c.parent ? prefixId(pre, c.parent) : undefined, layer } as DrawCmd);
    }
    stats.activeBranches += scene.stats.activeBranches;
    stats.mainBlossoms += scene.stats.mainBlossoms;
    stats.circles += scene.stats.circles;
    stats.visibleCircles += scene.stats.visibleCircles;
    scene.notes.forEach((n) => notes.add(scenes.length > 1 ? `${name}: ${n}` : n));
    void idx;
  });
  if (stats.circles > MAX_CIRCLES) {
    throw new BudgetError(`Alle Pflanzen zusammen ergäben ${stats.circles.toLocaleString('de-DE')} Kreise (Grenze ${MAX_CIRCLES.toLocaleString('de-DE')}). Bitte eine Pflanze ausblenden oder Blütenmenge verringern.`);
  }
  if (!scenes.length) notes.add('Alle Pflanzen sind ausgeblendet.');
  return { ...base, layers, commands, stats, notes: [...notes] };
}
