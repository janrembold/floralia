/**
 * Erzeugt alle Beispielausgaben von Generator 2 und führt die Druckabnahme durch:
 *   npm run outputs
 * Ergebnisse: outputs/ (SVG, Tafeln, Druck-PNGs, Beispielprojekte) und
 * outputs/pruefung/ (Renderervergleiche, Masken, bericht.json).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { Resvg } from '@resvg/resvg-js';
import { generate } from '../src/engine';
import { defaultSettings, KINDS, type Kind, type Settings } from '../src/engine/params';
import { NEUTRAL_PALETTE_ID, PALETTES, paletteLabel } from '../src/engine/palettes';
import { geometryHash, type CircleCmd, type Scene } from '../src/engine/scene';
import { buildSvg } from '../src/render/exportFile';
import { preflight } from '../src/render/preflight';
import { defaultProject, serializeProject, type Project } from '../src/state/project';
import { checkSvg } from '../tests/fixtures/svgCheck';
import { cmdClearance, makeClearance } from '../tests/fixtures/geometry';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'outputs');
const chk = join(out, 'pruefung');
rmSync(out, { recursive: true, force: true });
for (const d of [out, chk, join(out, 'projekte'), join(out, 'druck')]) mkdirSync(d, { recursive: true });
const report: Record<string, unknown> = { generator: generate({ settings: defaultSettings('mineral') }).generator };
const KIND_IDS: Kind[] = ['mineral', 'sonne', 'begegnung'];
const SEEDS = [41, 817, 6021];
const label = (k: Kind) => KINDS.find((x) => x.id === k)!.label;

/* ---------- Hilfen ---------- */
const decode = (buf: Buffer) => PNG.sync.read(buf);
const resvgPng = (svg: string, width: number) => Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' }).render().asPng());
function diffStats(a: PNG, b: PNG, x0 = 0, y0 = 0, w = a.width, h = a.height, bx0 = 0, by0 = 0) {
  const sum = [0, 0, 0];
  let max = 0, over32 = 0;
  const diff = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ia = ((y + y0) * a.width + (x + x0)) * 4;
      const ib = ((y + by0) * b.width + (x + bx0)) * 4;
      let m = 0;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs(a.data[ia + c] - b.data[ib + c]);
        sum[c] += d;
        if (d > m) m = d;
      }
      if (m > max) max = m;
      if (m > 32) over32++;
      const o = (y * w + x) * 4;
      const v = Math.min(255, m * 4);
      diff.data[o] = 255; diff.data[o + 1] = 255 - v; diff.data[o + 2] = 255 - v; diff.data[o + 3] = 255;
    }
  }
  const n = w * h;
  return { mittelRGB: sum.map((s) => +(s / n).toFixed(3)), mittel: +((sum[0] + sum[1] + sum[2]) / (3 * n)).toFixed(3), max, anteilUeber32: +(over32 / n).toFixed(5), diff };
}
function strip<T extends { diff: unknown }>(s: T): Omit<T, 'diff'> {
  const o: Record<string, unknown> = { ...s };
  delete o.diff;
  return o as Omit<T, 'diff'>;
}
function crop(p: PNG, x: number, y: number, w: number, h: number, scale = 1): PNG {
  const o = new PNG({ width: w * scale, height: h * scale });
  for (let yy = 0; yy < h * scale; yy++) for (let xx = 0; xx < w * scale; xx++) {
    const si = ((y + Math.floor(yy / scale)) * p.width + (x + Math.floor(xx / scale))) * 4;
    const di = (yy * w * scale + xx) * 4;
    for (let c = 0; c < 4; c++) o.data[di + c] = p.data[si + c];
  }
  return o;
}
const write = (path: string, p: PNG) => writeFileSync(path, PNG.sync.write(p));
function projectFor(kind: Kind, over: Partial<Settings> = {}, exp: Partial<Project['export']> = {}): Project {
  const p = defaultProject(kind);
  p.settings = { ...p.settings, ...over };
  p.export = { ...p.export, ...exp };
  return p;
}

/* ---------- Beispielprojekte (kuratiert) ---------- */
const curated: Record<Kind, Project> = {
  mineral: projectFor('mineral'),
  sonne: projectFor('sonne'),
  begegnung: projectFor('begegnung'),
};
curated.mineral.notes = 'Beispielprojekt: Startkomposition Mineralgarten, Turmalin, Seed 817.';
curated.sonne.notes = 'Beispielprojekt: Startkomposition Sonnenstand, Mondstein, Seed 41.';
curated.begegnung.notes = 'Beispielprojekt: Startkomposition Begegnung, Saphir & Kupfer, Seeds 6021 / 2909.';
for (const k of KIND_IDS) writeFileSync(join(out, 'projekte', `beispiel-${k}.json`), serializeProject(curated[k]));

/* ---------- Drei geprüfte SVG-Dateien (600 × 450 mm bzw. 450 × 600 mm, 3 mm Beschnitt) ---------- */
const svgs: Record<string, { file: string; svg: string; scene: Scene; project: Project; path: string }> = {};
function saveSvg(key: string, p: Project, dir = out) {
  const scene = generate({ settings: p.settings });
  const res = buildSvg(p, scene);
  const path = join(dir, res.filename);
  writeFileSync(path, res.svg);
  const c = checkSvg(res.svg);
  const intended = res.circles;
  svgs[key] = { file: res.filename, svg: res.svg, scene, project: p, path };
  return {
    datei: res.filename.startsWith('floralia') ? (dir === out ? res.filename : `pruefung/${res.filename}`) : res.filename, bytes: res.svg.length,
    wurzel: c.root, kreise: c.circles, beabsichtigteKreise: intended, kreiseStimmen: c.circles === intended,
    verboteneElemente: c.forbidden, fehlerhafteZahlen: c.badNumbers.length, unzulaessigeAttribute: c.badAttrs, offeneVerweise: c.dangling,
    idsEindeutig: new Set(c.ids).size === c.ids.length, ebenen: c.layerIds,
  };
}
const svgReport: Record<string, unknown> = {};
for (const k of KIND_IDS) {
  svgReport[k] = saveSvg(k, curated[k]);
  svgReport[`${k}-ohne-beschnitt`] = saveSvg(`${k}-ohne`, { ...curated[k], export: { ...curated[k].export, bleedMm: 0 } }, chk);
}
report.svg = svgReport;
console.log('SVG:', KIND_IDS.map((k) => svgs[k].file).join(', '));

/* ---------- Druckvorprüfung ---------- */
report.druckvorpruefung = Object.fromEntries(KIND_IDS.map((k) => {
  const v = svgs[k];
  const res = buildSvg(v.project, v.scene);
  const r = preflight(v.scene, res.layout, 0.1);
  return [k, { schwelleMm: 0.1, schmalsteKonturMm: r.minStrokeMm, schmalsterAstMm: r.minBranchMm, kleinsterKreisMm: r.minCircleDiameterMm, kritisch: r.criticalCount, nachArt: r.byKind }];
}));

/* ---------- Browser-Harness (derselbe Code wie die App) ---------- */
const bundle = await build({ entryPoints: [join(root, 'scripts/harness-entry.ts')], bundle: true, write: false, format: 'iife', platform: 'browser' });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });

type LayoutSpec = { widthMm: number; heightMm: number; bleedMm: number; fit: 'cover' | 'contain'; focusX: number; focusY: number };
async function canvasPng(p: Page, settings: Settings, o: { width: number; height: number; layout?: LayoutSpec; gray?: boolean }) {
  const res = await p.evaluate(([settings, o]) => {
    const F = (globalThis as any).Floralia;
    const scene = F.generate({ settings });
    const c = document.createElement('canvas');
    c.width = o.width; c.height = o.height;
    const layout = F.computeLayout(scene, o.layout ?? { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
    F.renderSceneToCanvas(scene, { ctx: c.getContext('2d'), pixelWidth: o.width, pixelHeight: o.height }, { layout, transparent: false }, { grayscale: !!o.gray });
    return { url: c.toDataURL('image/png'), hash: F.geometryHash(scene) };
  }, [settings, o] as const);
  return { png: Buffer.from(res.url.split(',')[1], 'base64'), hash: res.hash };
}
const layoutOf = (p: Project): LayoutSpec => ({ widthMm: p.export.widthMm, heightMm: p.export.heightMm, bleedMm: p.export.bleedMm, fit: p.export.fit, focusX: p.settings.focusX, focusY: p.settings.focusY });

/* ---------- Canvas gegen gespeicherte SVG (resvg) ---------- */
const rendererChecks: Record<string, unknown> = {};
for (const k of KIND_IDS) {
  for (const key of [k, `${k}-ohne`]) {
    const v = svgs[key];
    const portrait = v.scene.viewport.height > v.scene.viewport.width;
    const bleed = v.project.export.bleedMm > 0;
    // 0,5 mm je Einheit → 2 px je mm: 600 mm = 1200 E = 2400 px
    const w = portrait ? (bleed ? 1824 : 1800) : (bleed ? 2424 : 2400);
    const h = portrait ? (bleed ? 2424 : 2400) : (bleed ? 1824 : 1800);
    const cv = await canvasPng(page, v.project.settings, { width: w, height: h, layout: layoutOf(v.project) });
    if (cv.hash !== geometryHash(v.scene)) throw new Error('Browser-Szene weicht von Node-Szene ab: ' + key);
    const canvas = decode(cv.png);
    const rs = decode(resvgPng(v.svg, w));
    if (rs.width !== w || rs.height !== h) throw new Error(`resvg-Größe ${rs.width}×${rs.height}`);
    writeFileSync(join(chk, `${key}-canvas.png`), cv.png);
    writeFileSync(join(chk, `${key}-resvg.png`), PNG.sync.write(rs));
    const st = diffStats(canvas, rs);
    write(join(chk, `${key}-differenz.png`), st.diff);
    if (bleed) {
      const dx = Math.round(w * 0.45), dy = Math.round(h * 0.4);
      write(join(chk, `${key}-detail400-canvas.png`), crop(canvas, dx, dy, 160, 120, 4));
      write(join(chk, `${key}-detail400-resvg.png`), crop(rs, dx, dy, 160, 120, 4));
      write(join(chk, `${key}-detail400-differenz.png`), crop(st.diff, dx, dy, 160, 120, 4));
    }
    rendererChecks[key] = { pixel: `${w}×${h}`, geometrieHashGleich: true, ...strip(st), grenzwert: 3, bestanden: st.mittel <= 3 };
    console.log('Canvas vs. resvg', key, st.mittel, st.max);
  }
}
report.canvasVsResvg = rendererChecks;

/* ---------- Beschnitt: 2424 × 1824 minus 12 px je Seite = 2400 × 1800 ohne Beschnitt ---------- */
{
  const bl: Record<string, unknown> = {};
  for (const k of ['mineral', 'sonne'] as Kind[]) {
    const withBleed = decode(readFileSync(join(chk, `${k}-resvg.png`)));
    const without = decode(readFileSync(join(chk, `${k}-ohne-resvg.png`)));
    const st = diffStats(without, withBleed, 0, 0, 2400, 1800, 12, 12);
    write(join(chk, `${k}-beschnitt-vergleich-differenz.png`), st.diff);
    const cvB = decode(readFileSync(join(chk, `${k}-canvas.png`)));
    const cvN = decode(readFileSync(join(chk, `${k}-ohne-canvas.png`)));
    const st2 = diffStats(cvN, cvB, 0, 0, 2400, 1800, 12, 12);
    bl[k] = { resvg: { ...strip(st), bestanden: st.mittel <= 3 }, canvas: { ...strip(st2), bestanden: st2.mittel <= 3 } };
    console.log('Beschnitt', k, 'resvg', st.mittel, 'canvas', st2.mittel);
  }
  {
    // Hochformat 450 × 600 mm: 1824 × 2424 minus 12 px = 1800 × 2400
    const withBleed = decode(readFileSync(join(chk, 'begegnung-resvg.png')));
    const without = decode(readFileSync(join(chk, 'begegnung-ohne-resvg.png')));
    const st = diffStats(without, withBleed, 0, 0, 1800, 2400, 12, 12);
    bl.begegnungHochformat = { resvg: { ...strip(st), bestanden: st.mittel <= 3 } };
  }
  // Testkreis außerhalb der Fläche: nur mit Beschnitt sichtbar
  const p = curated.mineral;
  const base = generate({ settings: p.settings });
  const test: CircleCmd = { kind: 'circle', id: 'testkreis-beschnitt', layer: 'gruppen', cx: -3, cy: -3, r: 2, fill: '#ff0000', fillOpacity: 1, strokeOpacity: 0, strokeWidth: 0 };
  const sc: Scene = { ...base, commands: [...base.commands, test] };
  const withSvg = buildSvg(p, sc, { embedProject: false }).svg;
  const noSvg = buildSvg({ ...p, export: { ...p.export, bleedMm: 0 } }, sc, { embedProject: false }).svg;
  const img = decode(resvgPng(withSvg, 2424));
  const o = (6 * 2424 + 6) * 4; // Mitte des Testkreises: (−3 E + 6 E) × 2 px
  bl.testkreis = {
    imSvgMitBeschnitt: withSvg.includes('testkreis-beschnitt'),
    imSvgOhneBeschnitt: noSvg.includes('testkreis-beschnitt'),
    pixelImBeschnitt: [img.data[o], img.data[o + 1], img.data[o + 2]],
  };
  report.beschnitt = bl;
}

/* ---------- Zweites und drittes Programm: rsvg-convert, ImageMagick, Inkscape ---------- */
function tryTool(name: string, fn: () => unknown) {
  try {
    report[name] = fn();
  } catch (err) {
    report[name] = { fehler: String(err).slice(0, 400), hinweis: 'Programm nicht verfügbar oder fehlgeschlagen – nicht geprüft.' };
    console.log(name, 'nicht geprüft:', String(err).slice(0, 160));
  }
}
const srcSonne = svgs['sonne-ohne'].path;
tryTool('rsvgConvert', () => {
  const version = execFileSync('rsvg-convert', ['--version'], { encoding: 'utf8' }).trim();
  const res: Record<string, unknown> = { version };
  for (const k of KIND_IDS) {
    const portrait = k === 'begegnung';
    const dst = join(chk, `${k}-ohne-rsvg.png`);
    execFileSync('rsvg-convert', ['-w', portrait ? '1800' : '2400', '-o', dst, svgs[`${k}-ohne`].path], { stdio: 'pipe', timeout: 600000 });
    const rv = decode(readFileSync(dst));
    const st = diffStats(decode(readFileSync(join(chk, `${k}-ohne-resvg.png`))), rv);
    const cv = diffStats(decode(readFileSync(join(chk, `${k}-ohne-canvas.png`))), rv);
    res[k] = { groesse: `${rv.width}×${rv.height}`, vergleichMitResvg: strip(st), vergleichMitCanvas: strip(cv) };
    rmSync(dst);
    console.log('rsvg-convert', k, st.mittel, cv.mittel);
  }
  return res;
});
tryTool('imagemagick', () => {
  const version = execFileSync('convert', ['-version'], { encoding: 'utf8' }).split('\n')[0];
  const dst = join(chk, 'sonne-ohne-imagemagick.png');
  execFileSync('convert', ['-density', '101.6', '-background', 'none', srcSonne, dst], { stdio: 'pipe', timeout: 600000 });
  const im = decode(readFileSync(dst));
  const rs = decode(resvgPng(svgs['sonne-ohne'].svg, im.width));
  const st = im.width === rs.width && im.height === rs.height ? diffStats(rs, im) : null;
  rmSync(dst);
  return { version, groesse: `${im.width}×${im.height}`, vergleichMitResvg: st ? strip(st) : 'andere Größe' };
});
tryTool('inkscape', () => {
  const version = execFileSync('inkscape', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const res: Record<string, unknown> = { version };
  for (const k of KIND_IDS) {
    const src = svgs[`${k}-ohne`].path;
    const portrait = k === 'begegnung';
    const dst = join(chk, `${k}-ohne-inkscape.png`);
    execFileSync('inkscape', [src, '--export-type=png', `--export-filename=${dst}`, `--export-width=${portrait ? 1800 : 2400}`], { stdio: 'pipe', timeout: 600000 });
    const ik = decode(readFileSync(dst));
    const rs = decode(readFileSync(join(chk, `${k}-ohne-resvg.png`)));
    const st = ik.width === rs.width && ik.height === rs.height ? diffStats(rs, ik) : null;
    if (st) write(join(chk, `${k}-ohne-inkscape-differenz.png`), st.diff);
    rmSync(dst);
    // als Vektordokument öffnen: Objekte und Ebenen abfragen
    const q = execFileSync('inkscape', [src, '--query-all'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024, timeout: 600000 });
    const ids = q.trim().split('\n').map((l) => l.split(',')[0]);
    const circles = (svgs[`${k}-ohne`].svg.match(/<circle /g) || []).length;
    const circleIds = new Set([...svgs[`${k}-ohne`].svg.matchAll(/<circle id="([^"]+)"/g)].map((m) => m[1]));
    res[k] = {
      groesse: `${ik.width}×${ik.height}`, vergleichMitResvg: st ? strip(st) : 'andere Größe',
      objekte: ids.length, ebenen: ids.filter((i) => i.startsWith('ebene-')), kreiseImSvg: circles,
      kreiseVonInkscapeGefunden: ids.filter((i) => circleIds.has(i)).length,
    };
    console.log('Inkscape', k, st?.mittel, ids.length);
  }
  const pdf = join(chk, 'sonne-ohne-inkscape.pdf');
  execFileSync('inkscape', [srcSonne, '--export-type=pdf', `--export-filename=${pdf}`], { stdio: 'pipe', timeout: 600000 });
  res.pdfVektorExportBytes = readFileSync(pdf).length;
  return res;
});

/* ---------- Tafeln ---------- */
async function board(name: string, cells: { s: Settings; label: string }[], cols: number, cw: number, opts: { gray?: boolean; font?: number; labels?: boolean } = {}) {
  const url = await page.evaluate(([cells, cols, cw, opts]) => {
    const F = (globalThis as any).Floralia;
    const scenes = cells.map((c: any) => F.generate({ settings: c.s }));
    const pad = Math.max(6, Math.round(cw / 40)), lab = opts.labels === false ? 0 : Math.round((opts.font ?? 18) * 1.7);
    const rows = Math.ceil(cells.length / cols);
    // Zeilenhöhe je Zeile: Querformate bleiben flach, Hochformate bekommen ihre Höhe
    const rowH: number[] = [];
    for (let r = 0; r < rows; r++) rowH.push(Math.max(...scenes.slice(r * cols, r * cols + cols).map((s: any) => Math.round((cw * s.viewport.height) / s.viewport.width))));
    const rowY: number[] = [];
    let acc = pad;
    for (let r = 0; r < rows; r++) { rowY.push(acc); acc += rowH[r] + lab + pad; }
    const c = document.createElement('canvas');
    c.width = cols * (cw + pad) + pad;
    c.height = acc;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e4e1dc';
    ctx.fillRect(0, 0, c.width, c.height);
    cells.forEach((cell: any, i: number) => {
      const scene = scenes[i];
      const r = Math.floor(i / cols);
      const ch = rowH[r];
      const sw = Math.round(Math.min(cw, (ch * scene.viewport.width) / scene.viewport.height));
      const sh = Math.round((sw * scene.viewport.height) / scene.viewport.width);
      const x = pad + (i % cols) * (cw + pad) + (cw - sw) / 2;
      const y = rowY[r] + (ch - sh) / 2;
      const sub = document.createElement('canvas');
      sub.width = sw * 2; sub.height = sh * 2;
      const layout = F.computeLayout(scene, { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
      F.renderSceneToCanvas(scene, { ctx: sub.getContext('2d'), pixelWidth: sw * 2, pixelHeight: sh * 2 }, { layout, transparent: false }, { grayscale: !!opts.gray });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sub, x, y, sw, sh);
      if (lab) {
        ctx.fillStyle = '#2d2522';
        ctx.font = `${opts.font ?? 18}px sans-serif`;
        ctx.fillText(cell.label, pad + (i % cols) * (cw + pad), rowY[r] + ch + lab * 0.72);
      }
    });
    return c.toDataURL('image/png');
  }, [cells, cols, cw, opts] as const);
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
}
// 3 × 3: Bildtypen × Seeds 41, 817, 6021 in derselben neutralen Palette
const neutralCells = KIND_IDS.flatMap((k) => SEEDS.map((seed) => ({ s: { ...defaultSettings(k, seed), seedB: seed + 2088, paletteId: NEUTRAL_PALETTE_ID }, label: `${label(k)} · Seed ${seed}` })));
await board('vergleichstafel-3x3-neutral.png', neutralCells, 3, 560);
await board('vergleichstafel-3x3-graustufen.png', neutralCells, 3, 560, { gray: true });
await board('vergleichstafel-3x3-briefmarke.png', neutralCells, 3, 110, { labels: false });
report.vergleichstafel = { palette: paletteLabel(PALETTES.find((p) => p.id === NEUTRAL_PALETTE_ID)!), seeds: SEEDS, seedB: 'Seed + 2088 (Begegnung, zweites Feld)', geometrien: neutralCells.map((c) => geometryHash(generate({ settings: c.s }))) };

// Sechs neue Paletten mit identischer Geometrie, je Bildtyp
const gemCheck: Record<string, unknown> = {};
for (const k of KIND_IDS) {
  const gems = PALETTES.filter((p) => p.kind === 'gem');
  const cells = gems.map((p) => ({ s: { ...curated[k].settings, paletteId: p.id }, label: paletteLabel(p) }));
  await board(`paletten-${k}.png`, cells, 3, 520);
  const hashes = cells.map((c) => geometryHash(generate({ settings: c.s })));
  gemCheck[k] = { geometrieIdentisch: new Set(hashes).size === 1, hash: hashes[0] };
}
report.palettenGeometrie = gemCheck;

// Mengen 0/25/50/75/100 je Bildtyp (Ast- und Blütenmenge gemeinsam)
await board('mengen-0-25-50-75-100.png', KIND_IDS.flatMap((k) => [0, 25, 50, 75, 100].map((a) => ({ s: { ...curated[k].settings, params: { ...curated[k].settings.params, branchAmount: a, bloomAmount: a } }, label: `${label(k)} · ${a} %` }))), 5, 380, { font: 15 });

/* ---------- Druck-PNGs (4800 × 3600 bzw. 3600 × 4800) und 400 %-Details ---------- */
const printReport: Record<string, unknown> = {};
for (const k of KIND_IDS) {
  const portrait = k === 'begegnung';
  const w = portrait ? 3600 : 4800, h = portrait ? 4800 : 3600;
  const r = await canvasPng(page, curated[k].settings, { width: w, height: h });
  const file = `druck/${k}-${curated[k].settings.paletteId}-${w}x${h}.png`;
  writeFileSync(join(out, file), r.png);
  const img = decode(r.png);
  // 400 %: Ausschnitt um eine große Gruppe nahe der Bahn
  const sc = svgs[k].scene;
  const g = [...sc.groups].sort((a, b) => b.r - a.r)[0];
  const k2 = w / sc.viewport.width;
  const cw = 300, chh = 225;
  const cx = Math.max(0, Math.min(w - cw, Math.round(g.cx * k2 - cw / 2)));
  const cy = Math.max(0, Math.min(h - chh, Math.round(g.cy * k2 - chh / 2)));
  write(join(out, `druck/${k}-detail-400.png`), crop(img, cx, cy, cw, chh, 4));
  printReport[k] = { datei: file, pixel: `${w}×${h}`, detail: `druck/${k}-detail-400.png`, detailMitte: g.id };
}
report.druckPng = printReport;

/* ---------- Masken der freien Bahn ---------- */
const maskCases: { name: string; kind: Kind; over?: Partial<Settings>; params?: Partial<Settings['params']> }[] = [
  { name: 'Mineralgarten, schmalste Bahn 2 %', kind: 'mineral', params: { pathWidth: 2 } },
  { name: 'Mineralgarten, breiteste Bahn 35 %', kind: 'mineral', params: { pathWidth: 35 } },
  { name: 'Sonnenstand, steile Kurve', kind: 'sonne', over: { path: [{ x: 0.05, y: 0.1 }, { x: 0.5, y: 0.85 }, { x: 0.55, y: 0.15 }, { x: 0.95, y: 0.9 }] } },
  { name: 'Sonnenstand, hohe Dichte', kind: 'sonne', params: { bloomAmount: 100, circlesPerGroup: 60, innerRings: 4, edgeDensity: 100, size: 200 } },
  { name: 'Begegnung, 16:9', kind: 'begegnung', over: { aspect: '16:9' } },
  { name: 'Begegnung, 9:16, hohe Dichte', kind: 'begegnung', over: { aspect: '9:16' }, params: { bloomAmount: 100, branchAmount: 100, edgeDensity: 100 } },
];
const maskReport: Record<string, unknown>[] = [];
const maskTiles: Buffer[] = [];
for (const m of maskCases) {
  const st = { ...defaultSettings(m.kind), ...m.over, showBackground: false };
  st.params = { ...st.params, ...m.params };
  const scene = generate({ settings: st });
  const clear = makeClearance(scene);
  let minClear = Infinity;
  for (const c of scene.commands) minClear = Math.min(minClear, cmdClearance(c, clear));
  // Raster: Pixel innerhalb der Bahn (mit 1 px Toleranz) dürfen nur Papier zeigen
  const p = projectFor(m.kind, st, { bleedMm: 0, widthMm: scene.viewport.width / 2, heightMm: scene.viewport.height / 2 });
  const svg = buildSvg(p, scene, { embedProject: false }).svg;
  const W = 900;
  const img = decode(resvgPng(svg, W));
  const k = W / scene.viewport.width;
  const paper = [1, 3, 5].map((i) => parseInt(scene.paper.slice(i, i + 2), 16));
  let inside = 0, bad = 0;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const d = clear((x + 0.5) / k, (y + 0.5) / k);
    const o = (y * img.width + x) * 4;
    if (d < -1.5 / k) {
      inside++;
      const diff = Math.max(...paper.map((c, j) => Math.abs(c - img.data[o + j])));
      if (diff > 8) { bad++; img.data[o] = 230; img.data[o + 1] = 0; img.data[o + 2] = 40; }
      else { img.data[o] = Math.round(img.data[o] * 0.55 + 60 * 0.45); img.data[o + 1] = Math.round(img.data[o + 1] * 0.55 + 150 * 0.45); img.data[o + 2] = Math.round(img.data[o + 2] * 0.55 + 230 * 0.45); }
    }
  }
  maskTiles.push(PNG.sync.write(img));
  maskReport.push({ fall: m.name, kleinsterAbstandE: +minClear.toFixed(3), bahnPixel: inside, bedruckteBahnPixel: bad, kreise: scene.stats.circles, begrenzteKreise: scene.stats.limitedCircles });
  console.log('Maske', m.name, minClear.toFixed(2), bad);
}
maskTiles.forEach((b, i) => writeFileSync(join(chk, `maske-${i + 1}.png`), b));
execFileSync('montage', [...maskTiles.map((_, i) => join(chk, `maske-${i + 1}.png`)), '-tile', '3x2', '-geometry', '600x600+8+8', '-background', '#dddddd', join(chk, 'bahn-masken.png')]);
maskTiles.forEach((_, i) => rmSync(join(chk, `maske-${i + 1}.png`)));
report.bahnMasken = maskReport;

await browser.close();

/* ---------- Build enthält keine Altbestände ---------- */
tryTool('buildPruefung', () => {
  execFileSync('npx', ['vite', 'build'], { cwd: root, stdio: 'pipe' });
  const files = execFileSync('find', [join(root, 'dist'), '-type', 'f'], { encoding: 'utf8' }).trim().split('\n');
  const text = files.filter((f) => /\.(js|css|html)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  return {
    dateien: files.map((f) => f.replace(root + '/', '')),
    bilderImBuild: files.filter((f) => /\.(png|jpe?g|webp|gif)$/.test(f)).length,
    altgeometrie: /floralia-referenz|generateStudio|generateClassic|classicScene|17\.?152/i.test(text),
  };
});

/* große Zwischenbilder nicht behalten (reproduzierbar) */
for (const k of KIND_IDS) for (const key of [k, `${k}-ohne`]) for (const suf of ['canvas', 'resvg']) rmSync(join(chk, `${key}-${suf}.png`), { force: true });
for (const k of KIND_IDS) for (const key of [k, `${k}-ohne`]) rmSync(join(chk, `${key}-differenz.png`), { force: true });

writeFileSync(join(chk, 'bericht.json'), JSON.stringify(report, null, 2));
console.log('fertig');
