import { classicRng } from './random';
import { classicColors, CLASSIC_RINGS_MAIN } from './palettes';
import type { CircleCmd, DrawCmd, LayerId, LineCmd, Scene } from './scene';
import { SCENE_VERSION } from './scene';

/**
 * Klassik: verlustarme Extraktion der HTML-Referenz in die gemeinsame Szene.
 * Reihenfolge der Zufallsaufrufe, Seeds, Transformation, Schichtreihenfolge
 * und Farbableitung entsprechen exakt dem Original. Wo das Original über den
 * Canvas-Zustand wirkt (globalAlpha ignoriert Werte außerhalb [0, 1]), wird
 * dieses Verhalten nachgebildet.
 */

export const CLASSIC_GENERATOR = 'floralia-classic-1';

export interface ClassicSettings {
  seed: number;
  /** 0–11: Kamelie, Indigo, Herbstgold, Tusche, danach acht Wada-Kombinationen */
  palette: number;
  density: number; // 0–100
  size: number; // 25–180
  alpha: number; // 0–100
  depth: number; // 0–100
  zoom: number; // 100–250
}

export const CLASSIC_DEFAULTS: ClassicSettings = {
  seed: 2319,
  palette: 0,
  density: 79,
  size: 100,
  alpha: 66,
  depth: 63,
  zoom: 100,
};

export const CLASSIC_LIMITS: Record<Exclude<keyof ClassicSettings, 'seed' | 'palette'>, [number, number]> = {
  density: [0, 100],
  size: [25, 180],
  alpha: [0, 100],
  depth: [0, 100],
  zoom: [100, 250],
};

type Path = [number, number, number, number, number, number, number, number];

const LAYER_IDS: LayerId[] = ['classic-light', 'classic-smoke', 'classic-main'];

export function generateClassic(s: ClassicSettings): Scene {
  const pi = Math.PI;
  const cos = Math.cos;
  const sin = Math.sin;
  const seed = s.seed;
  const idx = s.palette;
  const density = s.density / 100;
  const size = s.size / 100;
  const alpha = s.alpha / 100;
  const depth = s.depth / 100;
  const z = s.zoom / 100;

  const { paper, ink, light, colors, set } = classicColors(idx);
  const commands: DrawCmd[] = [];
  let circles = 0;
  let mainBuds = 0;
  let mainBranches = 0;

  // Nachbildung von CanvasRenderingContext2D.globalAlpha: ungültige Werte werden ignoriert
  let globalAlpha = 1;
  const setAlpha = (v: number) => {
    if (Number.isFinite(v) && v >= 0 && v <= 1) globalAlpha = v;
  };

  function layer(mode: 0 | 1 | 2, base: number, paths: Path[]) {
    const r = classicRng(base);
    const lines: [number, number, number, number, number, boolean][] = [];
    const buds: [number, number, number, number, number, number, number][] = [];
    const layerId = LAYER_IDS[mode];

    function grow(x: number, y: number, X: number, Y: number, w: number, d: number, tone: number, scale: number) {
      if (mode === 2) mainBranches++;
      const dx = X - x;
      const dy = Y - y;
      const L = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const bend = (r() - 0.5) * 0.49;
      const n = 4 + Math.floor(r() * 4);
      let side = r() < 0.5 ? 1 : -1;
      let px = 0;
      let py = 0;
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        const b = bend * sin(pi * f) + (r() - 0.5) * 0.055 * (i < n ? 1 : 0);
        const u = x + dx * f - dy * b;
        const v = y + dy * f + dx * b;
        lines.push([i === 1 ? x : px, i === 1 ? y : py, u, v, w * (1 - 0.54 * f), x === 475]);
        px = u;
        py = v;
        if (d && (i === n || i === Math.ceil(n * 0.54) || (i === n - 1 && r() < 0.32))) {
          let angle = a + side * (0.29 + r() * 0.96);
          const len = L * (0.34 + 0.42 * r());
          if (v > 570 && sin(angle) > 0.2) angle = -angle;
          grow(u, v, u + cos(angle) * len, v + sin(angle) * len, w * (0.43 + 0.22 * r()), d - 1, tone + (r() - 0.5) * 3, scale * (0.67 + r() * 0.46));
          side *= -1;
        }
      }
      buds.push([X, Y, scale * (0.24 + 1.27 * r() ** 2), tone, r(), Math.floor(r() * 4294967296), d]);
    }

    let trunk: typeof lines = [];
    for (const path of paths) {
      let [x] = path;
      const [, y, X, Y, w, d, t, sc] = path;
      if (mode === 2 && x > 400 && x < 550 && trunk.length) {
        const seg = trunk.find(([, b, , v]) => b >= y && v <= y);
        if (seg) {
          const [a, b, u, v] = seg;
          x = a + ((u - a) * (y - b)) / (v - b);
        }
      }
      grow(x, y, X + (r() - 0.5) * 95, Y + (r() - 0.5) * 70, w, d, t, sc);
      if (!trunk.length) trunk = lines.filter((l) => l[5] && l[1] > l[3]);
    }

    setAlpha([depth * 0.62, depth * 0.79, 0.94][mode]);
    const lineStyle = mode === 0 ? light : ink;
    lines.forEach(([x, y, u, v, w], i) => {
      const cmd: LineCmd = {
        kind: 'line', id: `k${mode}-ast-${i}`, layer: layerId,
        x1: x, y1: y, x2: u, y2: v, stroke: lineStyle, strokeOpacity: globalAlpha, strokeWidth: w * 1.23,
      };
      commands.push(cmd);
    });

    buds.forEach(([x, y, R, t, p, key, d], budIndex) => {
      if ((mode === 2 && p > density * (d > 2 ? 0.15 : 1)) || (mode === 1 && p > 0.63)) return;
      if (mode === 2) mainBuds++;
      const budId = `k${mode}-bluete-${budIndex}`;
      let local = 0;
      const q = classicRng(key);
      const pal = colors[mode === 1 ? 3 : idx];
      const pick = (a: number) => pal[Math.max(0, Math.min(9, Math.round(a)))];
      const rings = set ? set.inks : idx === 3 || mode !== 2 ? pal : CLASSIC_RINGS_MAIN;

      function bloom(x: number, y: number, R: number, t: number, level: number) {
        if (R < 1 || x < -2 * R || x > 1200 + 2 * R || y < -2 * R || y > 900 + 2 * R) return;
        let a = q() * pi * 2;
        const n = mode === 0 ? 6 : 9 + Math.floor(q() * 12);
        const hollow = q() < 0.18;
        for (let i = 0; i < n; i++) {
          const f = 1 - i / n;
          const rad = R * (0.1 + 0.49 * f) * (0.64 + 0.55 * q());
          const dist = R * f * (0.32 + 0.34 * q());
          a += 1.07 + q() * 1.5;
          circles++;
          const fill = mode === 0 ? (set ? light : '#fbf2e6') : pick(t + (q() - 0.5) * 3.3);
          setAlpha(mode === 0 ? depth * 0.17 : (mode === 1 ? depth * 0.36 : alpha) * (0.3 + 0.63 * q()) * (hollow ? 0.16 : 1));
          const cmd: CircleCmd = {
            kind: 'circle', id: `${budId}-k${local++}`, layer: layerId, parent: budId,
            cx: x + dist * cos(a), cy: y + dist * sin(a), r: rad,
            fill, fillOpacity: globalAlpha, strokeOpacity: 0, strokeWidth: 0,
          };
          if (mode) {
            cmd.stroke = q() < 0.33 ? rings[Math.floor(q() * rings.length)] : pick(t - 2 + q() * 3);
            cmd.strokeWidth = 0.25 + rad * 0.046 * q();
            setAlpha((mode === 1 ? depth : alpha) * (0.29 + 0.78 * q()));
            cmd.strokeOpacity = globalAlpha;
          }
          commands.push(cmd);
        }
        if (level) {
          bloom(x + R * (q() - 0.5) * 0.65, y + R * (q() - 0.5) * 0.65, R * (0.22 + 0.26 * q()), t + (q() - 0.5) * 5, level - 1);
          if (q() < 0.58) bloom(x + R * cos(a) * 0.84, y + R * sin(a) * 0.84, R * 0.24, t + 1, level - 1);
        }
      }
      bloom(x, y, R * (mode === 2 ? size * 1.24 : 1.26), mode === 1 ? 4 : t, mode === 0 ? 0 : 2);
    });
  }

  if (depth) {
    layer(0, seed + 60, [[390, 960, 230, 415, 5, 4, 8, 122], [620, 900, 930, 480, 3, 4, 8, 149], [1200, 750, 640, 420, 4, 3, 8, 132]]);
    layer(1, seed + 20, [[480, 814, 870, 352, 2.3, 4, 5, 62], [990, 760, 995, 410, 1.8, 3, 5, 50], [100, 640, 190, 221, 2, 3, 4, 48]]);
  }
  layer(2, seed, [
    [475, 936, 508, 549, 5.6, 4, 5, 48], [482, 780, 211, 493, 3.8, 4, 4, 67], [492, 685, 797, 392, 3.2, 4, 3, 69],
    [497, 664, 945, 511, 2.2, 3, 7, 43], [0, 762, 156, 576, 2, 3, 3, 69], [502, 595, 575, 180, 2.4, 4, 5, 64],
    [486, 733, 272, 240, 2, 4, 6, 56], [1200, 807, 1160, 617, 1.7, 3, 4, 67],
  ]);

  const visibleCircles = commands.filter(
    (c) => c.kind === 'circle' && ((c.fill && c.fillOpacity > 0) || (c.stroke && c.strokeOpacity > 0 && c.strokeWidth > 0)),
  ).length;

  return {
    version: SCENE_VERSION,
    generator: CLASSIC_GENERATOR,
    mode: 'classic',
    viewport: { width: 1200, height: 900 },
    paper,
    // Referenz: translate(600,380) scale(z) translate(-600,-380)
    transform: { scale: z, tx: 600 - 600 * z, ty: 380 - 380 * z },
    layers: [
      ...(depth
        ? [
            { id: 'classic-light' as const, label: 'Helle Silhouetten', group: 'background' as const },
            { id: 'classic-smoke' as const, label: 'Rauchgraue Vegetation', group: 'background' as const },
          ]
        : []),
      { id: 'classic-main', label: 'Hauptbaum und Blüten', group: 'main' },
    ],
    commands,
    stats: { activeBranches: mainBranches, mainBlossoms: mainBuds, circles, visibleCircles },
    notes: [],
  };
}
