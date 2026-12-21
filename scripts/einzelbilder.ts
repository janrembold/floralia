/**
 * Einzelbilder: je Bildtyp eine einzelne Pflanze, freigestellt auf Papier, in je einer Farbwelt.
 *   npm run einzelbilder        → outputs/einzelbilder/ (SVG mit 3 mm Beschnitt, PNG 2400 px lange Seite,
 *                                 uebersicht.png, falls ImageMagick installiert ist)
 * Achtung: `npm run outputs` leert outputs/ vollständig; danach dieses Skript erneut ausführen.
 *
 * Die Pflanzen stammen unverändert aus der Engine (dieselben Seeds, Regler und Farben wie in der App).
 * Das Skript wählt nur aus und rahmt neu:
 *  - Mineralgarten: eine einzige Ader (ein Startpunkt). Behalten werden die Ader und die Inseln,
 *    die an ihr hängen; freie Inseln, Bahnsaum und Schichtlinien entfallen. Die Ader wächst von unten ins Bild.
 *  - Sonnenstand: der Blütenkopf (Kreisgruppen und Verbindungslinien) ohne Bahnsaum, mittig gesetzt,
 *    wahlweise mit den blassen Umlaufbahnen.
 *  - Begegnung: nur das erste, feine Wachstumsfeld mit einem Stamm. Es wächst von unten ins Bild.
 * Format: 450 × 600 mm hoch (900 × 1200 Einheiten), 3 mm Beschnitt. Der Stamm läuft in den Beschnitt.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { generate } from '../src/engine';
import { BACKDROP_IDS, BACKDROP_LAYER, BACKDROPS, backdropCommands, type Backdrop } from '../src/engine/backdrop';
import type { Composition } from '../src/engine/compose';
import { resolvedColors } from '../src/engine/generate';
import { defaultSettings, type Kind, type Params, type Settings } from '../src/engine/params';
import { paletteLabel, resolvePalette } from '../src/engine/palettes';
import type { DrawCmd, Scene } from '../src/engine/scene';
import { buildSvg } from '../src/render/exportFile';
import { defaultProject, type Project } from '../src/state/project';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'outputs', process.env.BACKDROP && process.env.BACKDROP !== 'ohne' ? `einzelbilder-flaeche-${process.env.BACKDROP}` : 'einzelbilder');

export interface Einzelbild {
  name: string;
  kind: Kind;
  seed: number;
  palette: string;
  params?: Partial<Params>;
  /** Startpunkt der einen Pflanze (normalisiert); Mineralgarten: linke Kante, Begegnung: obere Kante */
  start?: number;
  /** blasse Hintergrundlinien des Bildtyps behalten */
  background?: boolean;
  /** Anteil der Bildhöhe, den die Pflanze höchstens einnimmt */
  fill?: number;
  /** Format: hoch 450 × 600 mm oder quer 600 × 450 mm */
  format?: 'hoch' | 'quer';
  /** optionale Hintergrundfläche (wie im Editor); `BACKDROP=nebel npm run einzelbilder` setzt sie für alle */
  backdrop?: Backdrop;
}


/* ---------- Geometrie-Hilfen ---------- */
type Rot = 0 | 90 | 180;
function rotatePt(x: number, y: number, rot: Rot): [number, number] {
  if (rot === 90) return [y, -x]; // linke Kante → unten
  if (rot === 180) return [-x, -y]; // obere Kante → unten
  return [x, y];
}
function rotateCmd(c: DrawCmd, rot: Rot): DrawCmd {
  if (rot === 0) return c;
  if (c.kind === 'circle') {
    const [cx, cy] = rotatePt(c.cx, c.cy, rot);
    return { ...c, cx, cy };
  }
  if (c.kind === 'line') {
    const [x1, y1] = rotatePt(c.x1, c.y1, rot);
    const [x2, y2] = rotatePt(c.x2, c.y2, rot);
    return { ...c, x1, y1, x2, y2 };
  }
  const pts = c.points.slice();
  for (let i = 0; i + 1 < pts.length; i += 2) [pts[i], pts[i + 1]] = rotatePt(pts[i], pts[i + 1], rot);
  return { ...c, points: pts };
}
function bbox(cmds: DrawCmd[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number, r = 0) => {
    x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
  };
  for (const c of cmds) {
    if (c.kind === 'circle') add(c.cx, c.cy, c.r);
    else if (c.kind === 'line') { add(c.x1, c.y1); add(c.x2, c.y2); }
    else for (let i = 0; i + 1 < c.points.length; i += 2) add(c.points[i], c.points[i + 1]);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
/** Punkte aller Astsilhouetten, für die Zugehörigkeit von Kreisgruppen */
function branchPoints(cmds: DrawCmd[]): number[] {
  const pts: number[] = [];
  for (const c of cmds) if (c.kind === 'polygon') for (let i = 0; i + 1 < c.points.length; i += 4) pts.push(c.points[i], c.points[i + 1]);
  return pts;
}
function nearBranch(pts: number[], x: number, y: number, d: number): boolean {
  for (let i = 0; i < pts.length; i += 2) if (Math.hypot(pts[i] - x, pts[i + 1] - y) < d) return true;
  return false;
}

/* ---------- Auswahl je Bildtyp ---------- */
function settingsFor(b: Einzelbild): Settings {
  const s = defaultSettings(b.kind, b.seed);
  s.paletteId = b.palette;
  s.params = { ...s.params, ...b.params };
  if (b.kind === 'mineral') s.starts = [{ x: -0.005, y: b.start ?? 0.5 }];
  if (b.kind === 'begegnung') {
    s.starts = [{ x: b.start ?? 0.5, y: -0.005 }];
    s.startsB = [];
  }
  return s;
}

function select(scene: Scene, b: Einzelbild): { cmds: DrawCmd[]; rot: Rot; rooted: boolean } {
  const all = scene.commands;
  if (b.kind === 'sonne') {
    const cmds = all.filter((c) => c.layer !== 'saum' && (b.background || c.layer !== 'hintergrund'));
    return { cmds, rot: 0, rooted: false };
  }
  if (b.kind === 'mineral') {
    const branches = all.filter((c) => c.layer === 'aeste');
    const pts = branchPoints(branches);
    const keepGroup = new Set(scene.groups.filter((g) => nearBranch(pts, g.cx, g.cy, g.r + 14)).map((g) => g.id));
    const cmds = all.filter((c) => c.layer === 'aeste' || ((c.layer === 'gruppen' || c.layer === 'facetten') && c.parent && keepGroup.has(c.parent)));
    return { cmds, rot: 90, rooted: true };
  }
  const cmds = all.filter((c) => c.layer === 'aeste-a' || c.layer === 'gruppen-a' || (b.background && c.id.startsWith('hg-feld-a')));
  return { cmds, rot: 180, rooted: true };
}

/** Szene mit neuer Fläche (900 × 1200 bzw. 1200 × 900): Pflanze gedreht, skaliert und gesetzt. */
function reframe(scene: Scene, b: Einzelbild, W: number, H: number): Scene {
  const { cmds: raw, rot, rooted } = select(scene, b);
  // Hintergrundlinien gehen nicht in die Rahmung ein
  const cmds = raw.map((c) => rotateCmd(c, rot));
  const box = bbox(cmds.filter((c) => c.layer !== 'hintergrund'));
  const fill = b.fill ?? (rooted ? 0.86 : 0.7);
  const scale = Math.min((W * (rooted ? 0.8 : 0.78)) / box.w, (H * fill) / box.h);
  const cx = (box.x0 + box.x1) / 2;
  const tx = W / 2 - cx * scale;
  // verwurzelt: Stammansatz läuft in den Beschnitt; sonst optisch mittig (etwas über der Mitte)
  const ty = rooted ? H + 10 - box.y1 * scale : H * 0.48 - ((box.y0 + box.y1) / 2) * scale;
  const layers = scene.layers.filter((l) => cmds.some((c) => c.layer === l.id));
  // Hintergrundfläche: im neuen Rahmen erzeugt (füllt das ganze Blatt), zurückgerechnet in Motivkoordinaten
  const variant = b.backdrop ?? 'ohne';
  if (variant !== 'ohne') {
    const frame = { W, H, path: { clearance: () => Infinity } } as unknown as Composition;
    const fl = backdropCommands(variant, frame, resolvedColors(settingsFor(b)), (b.params?.backdropAmount ?? 60) / 100, b.seed, b.kind)
      .map((c) => unframe(c, scale, tx, ty));
    cmds.unshift(...fl);
    layers.unshift({ id: BACKDROP_LAYER, label: `Fläche · ${BACKDROPS.find((x) => x.id === variant)!.label}`, group: 'background' });
  }
  return { ...scene, viewport: { width: W, height: H }, transform: { scale, tx, ty }, commands: cmds, layers };
}

function unframe(c: DrawCmd, scale: number, tx: number, ty: number): DrawCmd {
  const X = (x: number) => (x - tx) / scale;
  const Y = (y: number) => (y - ty) / scale;
  if (c.kind === 'circle') return { ...c, cx: X(c.cx), cy: Y(c.cy), r: c.r / scale, strokeWidth: c.strokeWidth / scale };
  if (c.kind === 'curve') return { ...c, points: c.points.map((v, i) => (i % 2 ? Y(v) : X(v))), strokeWidth: c.strokeWidth / scale };
  return c;
}

const FORMAT: Record<Kind, 'hoch' | 'quer'> = { mineral: 'hoch', sonne: 'quer', begegnung: 'quer' };

export const EINZELBILDER: Einzelbild[] = [
  { name: 'mineralgarten-turmalin', kind: 'mineral', seed: 41, palette: 'turmalin' },
  { name: 'mineralgarten-alexandrit', kind: 'mineral', seed: 3, palette: 'alexandrit' },
  { name: 'mineralgarten-madeira', kind: 'mineral', seed: 99, palette: 'madeira' },
  { name: 'sonnenstand-mondstein', kind: 'sonne', seed: 99, palette: 'mondstein', background: true },
  { name: 'sonnenstand-blauregen', kind: 'sonne', seed: 77, palette: 'wada-324', background: true },
  { name: 'sonnenstand-granatapfel-und-teich', kind: 'sonne', seed: 3, palette: 'wada-271', background: true },
  { name: 'begegnung-saphir-und-kupfer', kind: 'begegnung', seed: 99, palette: 'saphir-kupfer', params: { fieldRatio: 78 } },
  { name: 'begegnung-kamelie', kind: 'begegnung', seed: 77, palette: 'kamelie', params: { fieldRatio: 78 } },
  { name: 'begegnung-mondstein', kind: 'begegnung', seed: 12, palette: 'mondstein', params: { fieldRatio: 78 } },
];

export function render(b: Einzelbild): { project: Project; scene: Scene; svg: string; filename: string } {
  const p = defaultProject(b.kind);
  p.settings = settingsFor(b);
  const quer = (b.format ?? FORMAT[b.kind]) === 'quer';
  const [W, H] = quer ? [1200, 900] : [900, 1200];
  p.export = { ...p.export, widthMm: W / 2, heightMm: H / 2, bleedMm: 3, fit: 'contain', transparent: false };
  const scene = reframe(generate({ settings: p.settings }), b, W, H);
  const res = buildSvg(p, scene);
  return { project: p, scene, svg: res.svg, filename: `floralia-einzelbild_${b.name}_seed-${b.seed}.svg` };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const only = process.argv[2];
  const env = process.env.BACKDROP as Backdrop | undefined;
  if (env && !BACKDROP_IDS.includes(env)) throw new Error(`BACKDROP muss eines von ${BACKDROP_IDS.join(', ')} sein.`);
  const base = only ? EINZELBILDER.filter((b) => b.name.includes(only)) : EINZELBILDER;
  const list = env ? base.map((b) => ({ ...b, backdrop: env })) : base;
  if (!only) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const b of list) {
    const r = render(b);
    writeFileSync(join(out, r.filename), r.svg);
    const png = new Resvg(r.svg, { fitTo: { mode: r.scene.viewport.width > r.scene.viewport.height ? 'width' : 'height', value: Number(process.env.PX ?? 2400) } }).render().asPng();
    writeFileSync(join(out, r.filename.replace('.svg', '.png')), png);
    console.log(b.name, paletteLabel(resolvePalette(b.palette, [])), r.filename);
  }
  if (!only) overview(list);
}

/** Übersichtstafel 3 × 3 mit Beschriftung (ImageMagick `montage`, optional). */
function overview(list: Einzelbild[]) {
  const label = (b: Einzelbild) => {
    const k = { mineral: 'Mineralgarten', sonne: 'Sonnenstand', begegnung: 'Begegnung' }[b.kind];
    const pal = resolvePalette(b.palette, []);
    return `${k} · ${pal.name}`;
  };
  const png = (b: Einzelbild) => join(out, `floralia-einzelbild_${b.name}_seed-${b.seed}.png`);
  const bg = '#faf8f3';
  const row = (bs: Einzelbild[], geo: string, file: string) => {
    const args = ['-background', bg, '-font', 'DejaVu-Sans', '-pointsize', '18', '-fill', '#333'];
    for (const b of bs) args.push('-label', label(b), png(b));
    execFileSync('montage', [...args, '-tile', '3x', '-geometry', geo, file]);
  };
  try {
    const hoch = list.filter((b) => (b.format ?? FORMAT[b.kind]) === 'hoch');
    const quer = list.filter((b) => (b.format ?? FORMAT[b.kind]) === 'quer');
    const a = join(out, '_hoch.png'), b = join(out, '_quer.png');
    row(hoch, '600x800+20+16', a);
    row(quer, '800x600+20+16', b);
    const w = execFileSync('identify', ['-format', '%w', b]).toString();
    execFileSync('convert', [a, '-background', bg, '-gravity', 'center', '-extent', `${w}x`, b, '-append', '-depth', '8', join(out, 'uebersicht.png')]);
    rmSync(a); rmSync(b);
    console.log('Übersicht: uebersicht.png');
  } catch (e) {
    console.log('Übersicht nicht erzeugt (ImageMagick fehlt?):', (e as Error).message.split('\n')[0]);
  }
}
