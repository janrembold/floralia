/**
 * Hintergrundflächen hinter den Pflanzen (optional). Vier Varianten, alle nur aus
 * transparenten Kreisen und Kurven, damit Vorschau, PNG und SVG identisch bleiben
 * und das SVG ohne Filter oder Verläufe auskommt:
 *
 *   nebel        Farbnebel: weiche, aquarellartige Wolken aus vielen blassen Kreisen,
 *                kühl oben, warm unten, mit hellen Aussparungen
 *   lichtpunkte  verstreute, unscharf wirkende Lichtpunkte und blasse Ringe
 *   zweige       Schattenzweige: blasse, verzweigte Silhouetten weit hinter dem Motiv
 *   horizont     zwei breite Schleier (Himmel und Boden), dazwischen helle Tupfen
 *
 * Die Geometrie hängt nur von Seed, Bildtyp, Format und Variante ab. Die Stärke
 * (Regler „Hintergrundfläche“) wirkt ausschließlich auf die Deckkraft.
 * Die freie Bahn bleibt frei: Kreise werden an ihr verkleinert oder entfallen.
 */

import type { Composition } from './compose';
import { mixOklab } from './color';
import type { ResolvedColors } from './palettes';
import { clamp, keyed, range, soft, valueNoise, type Rng } from './random';
import type { DrawCmd } from './scene';

export type Backdrop = 'ohne' | 'nebel' | 'lichtpunkte' | 'zweige' | 'horizont';

export const BACKDROPS: { id: Backdrop; label: string; help: string }[] = [
  { id: 'ohne', label: 'Ohne', help: 'Nur Papier und die blassen Hintergrundlinien des Bildtyps.' },
  { id: 'nebel', label: 'Farbnebel', help: 'Weiche, aquarellartige Wolken in Palettentönen, kühl oben, warm unten, mit hellen Aussparungen.' },
  { id: 'lichtpunkte', label: 'Lichtpunkte', help: 'Verstreute, weich überlagerte Lichtpunkte und blasse Ringe, in Nestern verdichtet.' },
  { id: 'zweige', label: 'Schattenzweige', help: 'Blasse, verzweigte Silhouetten, die weit hinter dem Motiv wachsen, über einem leichten Bodenschleier.' },
  { id: 'horizont', label: 'Horizont', help: 'Ein kühler Schleier am oberen und ein warmer am unteren Rand, dazwischen helle Tupfen.' },
];

export const BACKDROP_IDS = BACKDROPS.map((b) => b.id);

export const BACKDROP_LAYER = 'flaeche';

interface Ctx {
  W: number;
  H: number;
  comp: Composition;
  colors: ResolvedColors;
  amount: number;
  out: DrawCmd[];
  n: number;
}

/** Töne: Hintergrundflächen bleiben nah am Papier. */
function tones(c: ResolvedColors) {
  const p = c.paper;
  const k = c.darkPaper ? 0.55 : 0.4;
  return {
    cool: mixOklab(c.structure, p, c.darkPaper ? 0.55 : 0.62),
    warm: mixOklab(c.companion[c.darkPaper ? 4 : 6], p, k),
    tint: mixOklab(c.main[c.darkPaper ? 4 : 7], p, k),
    accent: mixOklab(c.accent[c.darkPaper ? 4 : 7], p, 0.55),
    /** Aussparung: etwas heller als das Papier (bzw. Papier selbst auf hellem Papier) */
    light: c.darkPaper ? mixOklab(p, '#ffffff', 0.12) : mixOklab(p, '#ffffff', 0.6),
    ghost: c.darkPaper ? mixOklab(c.structure, p, 0.55) : mixOklab(c.structure, p, 0.78),
  };
}

function circle(x: Ctx, cx: number, cy: number, r: number, fill: string | undefined, op: number, stroke?: string, sw = 0) {
  const clear = x.comp.path.clearance(cx, cy) - 0.4 - (stroke ? sw / 2 : 0);
  if (clear < r) r = clear;
  if (r < 0.8) return;
  x.out.push({
    kind: 'circle', id: `fl-${x.n++}`, layer: BACKDROP_LAYER, cx, cy, r,
    fill, fillOpacity: fill ? clamp(op * x.amount, 0, 1) : 0,
    stroke, strokeOpacity: stroke ? clamp(op * x.amount, 0, 1) : 0, strokeWidth: stroke ? sw : 0,
  });
}

/** Wolke: Haufen weicher Kreise um einen Mittelpunkt, nach außen kleiner und blasser. */
function cloud(x: Ctx, rng: Rng, cx: number, cy: number, R: number, color: string, op: number, n: number, flat = 1) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * R;
    const px = cx + Math.cos(a) * d * (1 + 0.6 * (1 - flat));
    const py = cy + Math.sin(a) * d * flat;
    const f = 1 - d / R;
    const r = R * range(rng, 0.18, 0.5) * (0.45 + 0.55 * f);
    circle(x, px, py, r, color, op * (0.45 + 0.55 * f));
  }
}

function nebel(x: Ctx, rng: Rng, t: ReturnType<typeof tones>) {
  const { W, H } = x;
  const short = Math.min(W, H);
  const nClouds = 7 + Math.floor(rng() * 4);
  for (let i = 0; i < nClouds; i++) {
    const cx = range(rng, -0.1, 1.1) * W;
    const cy = range(rng, -0.05, 1.05) * H;
    const v = cy / H;
    const col = v < 0.45 ? t.cool : v > 0.62 ? t.warm : rng() < 0.5 ? t.tint : t.cool;
    cloud(x, rng, cx, cy, short * range(rng, 0.16, 0.32), col, 0.13, 34 + Math.floor(rng() * 20), range(rng, 0.55, 0.9));
  }
  // ein, zwei Farbinseln im Hauptton
  for (let i = 0; i < 2; i++) cloud(x, rng, range(rng, 0.15, 0.85) * W, range(rng, 0.2, 0.8) * H, short * 0.12, t.tint, 0.1, 18);
  // helle Aussparungen, die die Wolken aufbrechen
  for (let i = 0; i < 70; i++) {
    const r = short * range(rng, 0.008, 0.05) * (rng() < 0.15 ? 2.2 : 1);
    circle(x, rng() * W, rng() * H, r, t.light, range(rng, 0.35, 0.75));
  }
}

function lichtpunkte(x: Ctx, rng: Rng, t: ReturnType<typeof tones>, seed: number, kind: string) {
  const { W, H } = x;
  const short = Math.min(W, H);
  const field = valueNoise(keyed(seed, kind), 'flaeche-lichtpunkte', short * 0.35);
  let placed = 0;
  for (let tries = 0; tries < 6000 && placed < 520; tries++) {
    const px = range(rng, -0.03, 1.03) * W;
    const py = range(rng, -0.03, 1.03) * H;
    const dens = clamp(0.5 + 0.8 * field(px, py), 0, 1);
    if (rng() > dens * dens) continue;
    placed++;
    const big = rng() < 0.12;
    const r = short * (big ? range(rng, 0.03, 0.07) : range(rng, 0.004, 0.025));
    const u = rng();
    if (u < 0.22) {
      // blasser Ring
      circle(x, px, py, r, undefined, 0.5, rng() < 0.5 ? t.cool : t.tint, Math.max(0.35, r * 0.04));
    } else {
      const col = u < 0.5 ? t.tint : u < 0.72 ? t.cool : u < 0.92 ? t.warm : t.accent;
      circle(x, px, py, r, col, big ? 0.16 : range(rng, 0.2, 0.42));
      if (big && rng() < 0.6) circle(x, px + soft(rng) * r * 0.3, py + soft(rng) * r * 0.3, r * 0.55, t.light, 0.4);
    }
  }
}

/** Blasse Silhouettenzweige: einfache Rekursion mit sanft gebogenen, sich verjüngenden Kurven. */
function zweige(x: Ctx, rng: Rng, t: ReturnType<typeof tones>) {
  const { W, H } = x;
  const short = Math.min(W, H);
  // leichter Bodenschleier
  for (let i = 0; i < 5; i++) cloud(x, rng, (i + 0.5 + soft(rng) * 0.3) / 5 * W, H * range(rng, 0.85, 1.02), short * 0.22, i % 2 ? t.warm : t.cool, 0.08, 26, 0.5);
  const trees = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < trees; i++) {
    const bx = ((i + 0.5) / trees + soft(rng) * 0.12) * W;
    const ang = -Math.PI / 2 + soft(rng) * 0.35;
    const len = H * range(rng, 0.2, 0.3);
    branch(x, rng, t.ghost, bx, H + 10, ang, len, short * range(rng, 0.007, 0.011), 0, -Math.PI / 2);
  }
  // hängende Zweige von oben
  const hang = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < hang; i++) {
    const bx = range(rng, 0.1, 0.9) * W;
    branch(x, rng, t.ghost, bx, -10, Math.PI / 2 + soft(rng) * 0.5, H * 0.14, short * 0.006, 1, Math.PI / 2);
  }
}

function branch(x: Ctx, rng: Rng, color: string, px: number, py: number, ang: number, len: number, w: number, gen: number, up: number) {
  if (gen > 7 || len < 5 || w < 0.22) return;
  const steps = 4;
  let cx = px, cy = py, a = ang;
  const bend = soft(rng) * 0.18;
  const pts = [cx, cy];
  for (let st = 0; st < steps; st++) {
    // sanfte Krümmung, Zufall und leichter Zug nach oben bzw. unten
    a += bend + soft(rng) * 0.3;
    a += Math.atan2(Math.sin(up - a), Math.cos(up - a)) * 0.08;
    const seg = len / steps;
    const nx = cx + Math.cos(a) * seg;
    const ny = cy + Math.sin(a) * seg;
    pts.push(cx + Math.cos(a) * seg * 0.33, cy + Math.sin(a) * seg * 0.33, nx - Math.cos(a) * seg * 0.33, ny - Math.sin(a) * seg * 0.33, nx, ny);
    cx = nx; cy = ny;
  }
  if (curveFree(x, pts, w)) {
    x.out.push({ kind: 'curve', id: `fl-${x.n++}`, layer: BACKDROP_LAYER, points: pts, stroke: color, strokeOpacity: clamp((0.55 + 0.04 * gen) * x.amount, 0, 1), strokeWidth: w });
  }
  // Leittrieb läuft weiter, Seitentriebe zweigen kürzer und steiler ab
  const side = rng() < 0.5 ? -1 : 1;
  branch(x, rng, color, cx, cy, a - side * range(rng, 0.08, 0.3), len * range(rng, 0.72, 0.9), w * 0.72, gen + 1, up);
  branch(x, rng, color, cx, cy, a + side * range(rng, 0.45, 0.9), len * range(rng, 0.45, 0.7), w * 0.58, gen + 1, up);
  if (gen < 3 && rng() < 0.45) branch(x, rng, color, cx, cy, a - side * range(rng, 0.5, 0.95), len * range(rng, 0.35, 0.55), w * 0.5, gen + 2, up);
  // kleine Tupfen an den Spitzen
  if (gen >= 5 && rng() < 0.35) circle(x, cx, cy, range(rng, 1.2, 4), color, 0.3);
}

function curveFree(x: Ctx, pts: number[], w: number): boolean {
  for (let i = 0; i < pts.length; i += 2) if (x.comp.path.clearance(pts[i], pts[i + 1]) < w / 2 + 0.5) return false;
  return true;
}

function horizont(x: Ctx, rng: Rng, t: ReturnType<typeof tones>, seed: number, kind: string) {
  const { W, H } = x;
  const short = Math.min(W, H);
  const k = keyed(seed, kind);
  const nTop = valueNoise(k, 'flaeche-horizont-oben', W * 0.22);
  const nBot = valueNoise(k, 'flaeche-horizont-unten', W * 0.18);
  const cols = 26;
  for (let i = 0; i <= cols; i++) {
    const px = (i / cols) * W * 1.1 - W * 0.05;
    // Himmel: hängt unterschiedlich tief herab
    const depthTop = H * (0.16 + 0.12 * nTop(px, 0));
    for (let j = 0; j < 7; j++) {
      const py = range(rng, -0.04 * H, depthTop);
      circle(x, px + soft(rng) * 30, py, short * range(rng, 0.05, 0.13) * (1 - py / (depthTop * 1.6)), t.cool, 0.1);
    }
    // Boden: wellige Oberkante
    const top = H * (0.7 + 0.1 * nBot(px, 0));
    for (let j = 0; j < 8; j++) {
      const py = range(rng, top, H * 1.04);
      const f = (py - top) / (H - top + 1);
      circle(x, px + soft(rng) * 30, py, short * range(rng, 0.05, 0.12) * (0.6 + 0.5 * f), j % 3 === 0 ? t.tint : t.warm, 0.09);
    }
  }
  // helle Tupfen über beiden Schleiern
  for (let i = 0; i < 90; i++) {
    const py = rng() < 0.5 ? range(rng, 0, 0.26) * H : range(rng, 0.68, 1) * H;
    circle(x, rng() * W, py, short * range(rng, 0.006, 0.035), t.light, range(rng, 0.4, 0.8));
  }
  // vereinzelte Farbtupfer im Mittelfeld
  for (let i = 0; i < 26; i++) circle(x, rng() * W, range(rng, 0.25, 0.75) * H, short * range(rng, 0.003, 0.014), rng() < 0.7 ? t.tint : t.accent, 0.3);
}

export function backdropCommands(variant: Backdrop, comp: Composition, colors: ResolvedColors, amount: number, seed: number, kind: string): DrawCmd[] {
  if (variant === 'ohne' || amount <= 0) return [];
  const x: Ctx = { W: comp.W, H: comp.H, comp, colors, amount, out: [], n: 0 };
  const rng = keyed(seed, kind).stream('flaeche', variant, 'form');
  const t = tones(colors);
  if (variant === 'nebel') nebel(x, rng, t);
  else if (variant === 'lichtpunkte') lichtpunkte(x, rng, t, seed, kind);
  else if (variant === 'zweige') zweige(x, rng, t);
  else horizont(x, rng, t, seed, kind);
  return x.out;
}
