/**
 * Erzeugt alle Beispielausgaben und führt den Renderer-Abgleich durch:
 *   npm run outputs
 * Ergebnisse landen in outputs/ und outputs/pruefung/bericht.json.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { Resvg } from '@resvg/resvg-js';
import { generateScene, type GenerateRequest } from '../src/engine';
import { PALETTES, paletteLabel } from '../src/engine/palettes';
import { geometryHash, type Scene } from '../src/engine/scene';
import { buildSvg } from '../src/render/exportFile';
import { defaultProject, serializeProject, type Project } from '../src/state/project';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'outputs');
const chk = join(out, 'pruefung');
mkdirSync(chk, { recursive: true });
const report: Record<string, unknown> = {};

const req = (p: Project): GenerateRequest => (p.mode === 'classic' ? { mode: 'classic', classic: p.classic } : { mode: 'studio', studio: p.studio });

/* ---------- Projekte ---------- */
const studioProject = defaultProject();
const classicProject: Project = { ...defaultProject(), mode: 'classic', export: { ...defaultProject().export, bleedMm: 0 } };
const wadaProject: Project = { ...defaultProject(), studio: { ...defaultProject().studio, paletteId: 'wada-339' } };
writeFileSync(join(out, 'referenzprojekt-studio.json'), serializeProject(studioProject));
writeFileSync(join(out, 'referenzprojekt-klassik.json'), serializeProject(classicProject));
writeFileSync(join(out, 'referenzprojekt-studio-wada-339.json'), serializeProject(wadaProject));

/* ---------- SVG-Dateien ---------- */
const svgs: Record<string, { file: string; svg: string; scene: Scene; project: Project }> = {};
function saveSvg(key: string, p: Project) {
  const scene = generateScene(req(p));
  const res = buildSvg(p, scene);
  writeFileSync(join(out, res.filename), res.svg);
  svgs[key] = { file: res.filename, svg: res.svg, scene, project: p };
  return res;
}
const s1 = saveSvg('klassik', classicProject);
const s2 = saveSvg('studio339', wadaProject);
const s2b = saveSvg('studio339-ohne', { ...wadaProject, export: { ...wadaProject.export, bleedMm: 0 } });
const portrait: Project = { ...wadaProject, export: { ...wadaProject.export, widthMm: 420, heightMm: 594, bleedMm: 3, fit: 'cover' } };
const s3 = saveSvg('hochformat', portrait);
const portraitContain: Project = { ...defaultProject(), export: { ...defaultProject().export, widthMm: 297, heightMm: 420, bleedMm: 3, fit: 'contain' } };
const s4 = saveSvg('hochformat-eingepasst', portraitContain);
report.svg = Object.fromEntries(Object.entries(svgs).map(([k, v]) => [k, { datei: v.file, bytes: v.svg.length, kreise: (v.svg.match(/<circle /g) || []).length }]));
console.log('SVG:', s1.filename, s2.filename, s2b.filename, s3.filename, s4.filename);

/* ---------- Hilfen ---------- */
const decode = (buf: Buffer) => PNG.sync.read(buf);
function resvgPng(svg: string, width: number): Buffer {
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' }).render().asPng());
}
function diffStats(a: PNG, b: PNG, x0 = 0, y0 = 0, w = a.width, h = a.height, bx0 = 0, by0 = 0) {
  let sum = [0, 0, 0];
  let max = 0;
  let over32 = 0;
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
function crop(p: PNG, x: number, y: number, w: number, h: number, scale = 1): PNG {
  const o = new PNG({ width: w * scale, height: h * scale });
  for (let yy = 0; yy < h * scale; yy++) for (let xx = 0; xx < w * scale; xx++) {
    const si = ((y + Math.floor(yy / scale)) * p.width + (x + Math.floor(xx / scale))) * 4;
    const di = (yy * w * scale + xx) * 4;
    for (let c = 0; c < 4; c++) o.data[di + c] = p.data[si + c];
  }
  return o;
}
const write = (name: string, p: PNG) => writeFileSync(join(chk, name), PNG.sync.write(p));

/* ---------- Browser-Harness ---------- */
const bundle = await build({ entryPoints: [join(root, 'scripts/harness-entry.ts')], bundle: true, write: false, format: 'iife', platform: 'browser' });
const code = bundle.outputFiles[0].text;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html><body style="margin:0"></body></html>');
await page.addScriptTag({ content: code });

async function canvasPng(page: Page, r: GenerateRequest, opts: { width: number; height: number; layout: { widthMm: number; heightMm: number; bleedMm: number; fit: 'cover' | 'contain'; focusX: number; focusY: number }; transparent?: boolean }): Promise<{ png: Buffer; hash: string }> {
  const res = await page.evaluate(([r, o]) => {
    const F = (globalThis as any).Floralia;
    const scene = F.generateScene(r);
    const c = document.createElement('canvas');
    c.width = o.width; c.height = o.height;
    const layout = F.computeLayout(scene, o.layout);
    F.renderSceneToCanvas(scene, { ctx: c.getContext('2d'), pixelWidth: o.width, pixelHeight: o.height }, { layout, transparent: !!o.transparent });
    return { url: c.toDataURL('image/png'), hash: F.geometryHash(scene) };
  }, [r, opts] as const);
  return { png: Buffer.from(res.url.split(',')[1], 'base64'), hash: res.hash };
}

/* ---------- 1. Klassik gegen Original-HTML (Pixel) ---------- */
{
  const ref = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await ref.goto('file://' + join(root, 'reference/floralia-referenz.html'));
  const url = await ref.evaluate(() => (document.getElementById('art') as HTMLCanvasElement).toDataURL('image/png'));
  const refPng = decode(Buffer.from(url.split(',')[1], 'base64'));
  const ours = decode((await canvasPng(page, req(classicProject), { width: 2400, height: 1800, layout: { widthMm: 1200, heightMm: 900, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 } })).png);
  const st = diffStats(refPng, ours);
  write('klassik-original-vs-canvas-diff.png', st.diff);
  report.klassikOriginalVsCanvas = { ...st, diff: undefined };
  await ref.close();
  console.log('Klassik Original vs. Canvas', st.mittel, st.max);
}

/* ---------- 2. Canvas gegen gespeicherte SVG (resvg), mit und ohne Beschnitt ---------- */
const rendererChecks: Record<string, unknown> = {};
for (const [key, w, h] of [['klassik', 2400, 1800], ['studio339-ohne', 2400, 1800], ['studio339', 2424, 1824]] as const) {
  const v = svgs[key];
  const e = v.project.export;
  const cv = await canvasPng(page, req(v.project), { width: w, height: h, layout: { widthMm: e.widthMm, heightMm: e.heightMm, bleedMm: e.bleedMm, fit: e.fit, focusX: v.project.studio.focusX, focusY: v.project.studio.focusY } });
  if (cv.hash !== geometryHash(v.scene)) throw new Error('Browser-Szene weicht von Node-Szene ab');
  const canvas = decode(cv.png);
  const rs = decode(resvgPng(v.svg, w));
  if (rs.width !== w || rs.height !== h) throw new Error(`resvg-Größe ${rs.width}×${rs.height}`);
  writeFileSync(join(chk, `${key}-canvas.png`), cv.png);
  writeFileSync(join(chk, `${key}-resvg.png`), PNG.sync.write(rs));
  const st = diffStats(canvas, rs);
  write(`${key}-differenz.png`, st.diff);
  // 400 %-Detail: Bildmitte oben und linker Rand
  const dx = Math.round(w * 0.42), dy = Math.round(h * 0.3);
  write(`${key}-detail400-canvas.png`, crop(canvas, dx, dy, 150, 110, 4));
  write(`${key}-detail400-resvg.png`, crop(rs, dx, dy, 150, 110, 4));
  rendererChecks[key] = { pixel: `${w}×${h}`, geometrieHash: cv.hash, ...st, diff: undefined };
  console.log('Canvas vs. resvg', key, st.mittel, st.max);
}
report.canvasVsResvg = rendererChecks;

/* ---------- 3. Beschnitt: 2424 × 1824 minus 12 px je Seite = Export ohne Beschnitt ---------- */
{
  const withBleed = decode(resvgPng(svgs['studio339'].svg, 2424));
  const without = decode(resvgPng(svgs['studio339-ohne'].svg, 2400));
  const st = diffStats(without, withBleed, 0, 0, 2400, 1800, 12, 12);
  write('beschnitt-vergleich-differenz.png', st.diff);
  const cvB = decode(readFileSync(join(chk, 'studio339-canvas.png')));
  const cvN = decode(readFileSync(join(chk, 'studio339-ohne-canvas.png')));
  const st2 = diffStats(cvN, cvB, 0, 0, 2400, 1800, 12, 12);
  report.beschnitt = { resvg: { ...st, diff: undefined }, canvas: { ...st2, diff: undefined } };
  console.log('Beschnitt resvg', st.mittel, st.max, 'canvas', st2.mittel, st2.max);
}

/* ---------- 4. Weitere Programme: ImageMagick (über librsvg) und Inkscape ---------- */
function tryTool(name: string, fn: () => unknown) {
  try {
    report[name] = fn();
  } catch (err) {
    report[name] = { fehler: String(err).slice(0, 400), hinweis: 'Programm nicht verfügbar oder fehlgeschlagen – nicht geprüft.' };
    console.log(name, 'nicht geprüft:', String(err).slice(0, 160));
  }
}
const src0 = join(out, svgs['studio339-ohne'].file);
const resvgRef = () => decode(readFileSync(join(chk, 'studio339-ohne-resvg.png')));
tryTool('imagemagick', () => {
  const version = execFileSync('convert', ['-version'], { encoding: 'utf8' }).split('\n')[0];
  const delegate = execFileSync('convert', ['-list', 'delegate'], { encoding: 'utf8' }).split('\n').filter((l) => /svg =>/.test(l)).join(' ').trim();
  const dst = join(chk, 'studio339-ohne-imagemagick.png');
  execFileSync('convert', ['-density', '101.6', '-background', 'none', src0, dst], { stdio: 'pipe', timeout: 600000 });
  const im = decode(readFileSync(dst));
  // librsvg (Delegat) rendert Millimeter mit 96 dpi: 600 mm → round(600 / 25,4 × 96) = 2268 px
  const rs = decode(resvgPng(svgs['studio339-ohne'].svg, im.width));
  const st = im.width === rs.width && im.height === rs.height ? diffStats(rs, im) : null;
  if (st) write('studio339-ohne-imagemagick-differenz.png', st.diff);
  console.log('ImageMagick', im.width, im.height, st?.mittel);
  return { version, delegate, groesse: `${im.width}×${im.height}`, erwarteteGroesseBei96dpi: `${Math.round(600 / 25.4 * 96)}×${Math.round(450 / 25.4 * 96)}`, vergleichMitResvg: st ? { ...st, diff: undefined } : 'andere Größe' };
});
tryTool('rsvgConvert', () => {
  const version = execFileSync('rsvg-convert', ['--version'], { encoding: 'utf8' }).trim();
  const dst = join(chk, 'studio339-ohne-rsvg.png');
  execFileSync('rsvg-convert', ['-w', '2400', '-o', dst, src0], { stdio: 'pipe', timeout: 600000 });
  const rv = decode(readFileSync(dst));
  const st = diffStats(resvgRef(), rv);
  const cv = diffStats(decode(readFileSync(join(chk, 'studio339-ohne-canvas.png'))), rv);
  console.log('rsvg-convert', rv.width, rv.height, st.mittel, cv.mittel);
  return { version, groesse: `${rv.width}×${rv.height}`, vergleichMitResvg: { ...st, diff: undefined }, vergleichMitCanvas: { ...cv, diff: undefined } };
});
tryTool('inkscape', () => {
  const version = execFileSync('inkscape', ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const dst = join(chk, 'studio339-ohne-inkscape.png');
  execFileSync('inkscape', [src0, '--export-type=png', `--export-filename=${dst}`, '--export-width=2400', '--export-background-opacity=0'], { stdio: 'pipe', timeout: 600000 });
  const ik = decode(readFileSync(dst));
  const rs = resvgRef();
  const st = ik.width === rs.width && ik.height === rs.height ? diffStats(rs, ik) : null;
  if (st) write('studio339-ohne-inkscape-differenz.png', st.diff);
  // Als Vektoreditor öffnen: Objekte und Ebenen abfragen
  const q = execFileSync('inkscape', [src0, '--query-all'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024, timeout: 600000 });
  const lines = q.trim().split('\n');
  const ids = lines.map((l) => l.split(',')[0]);
  const ebenen = ids.filter((i) => i.startsWith('ebene-'));
  const kreise = ids.filter((i) => /-k\d+$/.test(i) || /k\d+$/.test(i)).length;
  // Vektor-PDF aus derselben Datei (Weiterverarbeitung im Layoutprogramm)
  const pdf = join(chk, 'studio339-ohne-inkscape.pdf');
  execFileSync('inkscape', [src0, '--export-type=pdf', `--export-filename=${pdf}`], { stdio: 'pipe', timeout: 600000 });
  const pdfBytes = readFileSync(pdf).length;
  console.log('Inkscape', ik.width, ik.height, st?.mittel, 'Objekte', ids.length);
  return {
    version, groesse: `${ik.width}×${ik.height}`, vergleichMitResvg: st ? { ...st, diff: undefined } : 'andere Größe',
    objekte: ids.length, ebenen, objekteMitKreisId: kreise, pdfVektorExportBytes: pdfBytes,
  };
});

/* ---------- 5. Vergleichstafeln ---------- */
async function board(name: string, cells: { r: GenerateRequest; label: string }[], cols: number, cw = 600) {
  const url = await page.evaluate(([cells, cols, cw]) => {
    const F = (globalThis as any).Floralia;
    const ch = Math.round((cw * 3) / 4);
    const pad = 16, lab = 30;
    const rows = Math.ceil(cells.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * (cw + pad) + pad;
    c.height = rows * (ch + pad + lab) + pad;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e7e1d8';
    ctx.fillRect(0, 0, c.width, c.height);
    cells.forEach((cell: any, i: number) => {
      const scene = F.generateScene(cell.r);
      const x = pad + (i % cols) * (cw + pad);
      const y = pad + Math.floor(i / cols) * (ch + pad + lab);
      const sub = document.createElement('canvas');
      const sh = Math.round((cw * scene.viewport.height) / scene.viewport.width);
      sub.width = cw; sub.height = sh;
      const layout = F.computeLayout(scene, { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
      F.renderSceneToCanvas(scene, { ctx: sub.getContext('2d'), pixelWidth: cw, pixelHeight: sh }, { layout, transparent: false });
      ctx.drawImage(sub, x, y, cw, Math.min(ch, sh));
      ctx.fillStyle = '#2d2522';
      ctx.font = '18px sans-serif';
      ctx.fillText(cell.label + ` · ${scene.stats.circles.toLocaleString('de-DE')} Kreise`, x, y + ch + 22);
    });
    return c.toDataURL('image/png');
  }, [cells, cols, cw] as const);
  writeFileSync(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
}
const st0 = defaultProject().studio;
await board('vergleich-paletten-studio.png', PALETTES.map((p) => ({ r: { mode: 'studio', studio: { ...st0, paletteId: p.id } }, label: paletteLabel(p) })), 4);
await board('vergleich-paletten-klassik.png', PALETTES.map((p, i) => ({ r: { mode: 'classic', classic: { ...defaultProject().classic, palette: i } }, label: paletteLabel(p) })), 4);
const seeds = [1408, 2319, 90210];
const variants = ['weite-krone', 'seitlicher-zweig', 'haengender-garten'] as const;
await board('vergleich-seeds-varianten.png', seeds.flatMap((seed, i) => variants.map((v) => ({ r: { mode: 'studio' as const, studio: { ...st0, seed, variant: v, paletteId: PALETTES[(i * 3 + 4) % 12].id } }, label: `Seed ${seed} · ${v}` }))), 3);
await board('vergleich-mengen.png', [25, 50, 100].flatMap((b) => [25, 64, 100].map((bl) => ({ r: { mode: 'studio' as const, studio: { ...st0, params: { ...st0.params, branchAmount: b, bloomAmount: bl } } }, label: `Äste ${b} % · Blüten ${bl} %` }))), 3);

/* ---------- 6. PNG-Beispiele 4800 × 3600 ---------- */
for (const [name, p] of [['beispiel-studio-kamelie-4800x3600.png', studioProject], ['beispiel-studio-wada-339-4800x3600.png', wadaProject]] as const) {
  const r = await canvasPng(page, req(p), { width: 4800, height: 3600, layout: { widthMm: 1200, heightMm: 900, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 } });
  writeFileSync(join(out, name), r.png);
}
await browser.close();

writeFileSync(join(chk, 'bericht.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
