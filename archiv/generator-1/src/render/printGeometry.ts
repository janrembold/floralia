/**
 * Druckgeometrie: Endformat in Millimetern, Beschnitt außen addiert,
 * ein einziger Skalierungsfaktor für beide Achsen.
 *
 * Beispiel 1200 × 900 E → 600 × 450 mm, 3 mm Beschnitt:
 *   0,5 mm/E · 6 E Beschnitt · width="606mm" height="456mm" viewBox="-6 -6 1212 912"
 */

export type Fit = 'cover' | 'contain';

export interface PrintSpec {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  fit: Fit;
  /** Fokuspunkt beim füllenden Beschnitt, normalisiert */
  focusX: number;
  focusY: number;
}

export interface PrintLayout {
  /** Millimeter je logischer Einheit */
  mmPerUnit: number;
  /** Endformat in logischen Koordinaten */
  trim: { x: number; y: number; width: number; height: number };
  bleedUnits: number;
  viewBox: { x: number; y: number; width: number; height: number };
  docWidthMm: number;
  docHeightMm: number;
  /** Ränder beim Einpassen (logische Einheiten, innerhalb des Endformats) */
  margins: { left: number; right: number; top: number; bottom: number };
  /** Anteil des Motivs, der beim füllenden Beschnitt wegfällt */
  croppedShare: number;
  /** Motiv nur innerhalb der Szenenfläche zeigen (beim Einpassen nötig) */
  clipToArtwork: boolean;
}

export const PRESETS: { id: string; label: string; w: number; h: number }[] = [
  { id: 'a4', label: 'A4 · 297 × 210 mm', w: 297, h: 210 },
  { id: 'a3', label: 'A3 · 420 × 297 mm', w: 420, h: 297 },
  { id: 'a2', label: 'A2 · 594 × 420 mm', w: 594, h: 420 },
  { id: 'a1', label: 'A1 · 841 × 594 mm', w: 841, h: 594 },
  { id: '400x300', label: '400 × 300 mm', w: 400, h: 300 },
  { id: '600x450', label: '600 × 450 mm', w: 600, h: 450 },
  { id: '800x600', label: '800 × 600 mm', w: 800, h: 600 },
];

export const MIN_FORMAT_MM = 100;
export const MAX_FORMAT_MM = 2000;
export const MAX_BLEED_MM = 10;

export function computeLayout(scene: { viewport: { width: number; height: number } }, spec: PrintSpec): PrintLayout {
  const W = scene.viewport.width;
  const H = scene.viewport.height;
  const sx = spec.widthMm / W;
  const sy = spec.heightMm / H;
  const mmPerUnit = spec.fit === 'cover' ? Math.max(sx, sy) : Math.min(sx, sy);
  const w = spec.widthMm / mmPerUnit;
  const h = spec.heightMm / mmPerUnit;
  let x: number;
  let y: number;
  if (spec.fit === 'cover') {
    x = Math.min(Math.max(spec.focusX * W - w / 2, 0), W - w);
    y = Math.min(Math.max(spec.focusY * H - h / 2, 0), H - h);
  } else {
    x = (W - w) / 2;
    y = (H - h) / 2;
  }
  // Rundungsrauschen bei exakt passendem Seitenverhältnis entfernen
  const snap = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
  x = snap(x);
  y = snap(y);
  const bleedUnits = spec.bleedMm / mmPerUnit;
  return {
    mmPerUnit,
    trim: { x, y, width: w, height: h },
    bleedUnits,
    viewBox: { x: x - bleedUnits, y: y - bleedUnits, width: w + 2 * bleedUnits, height: h + 2 * bleedUnits },
    docWidthMm: spec.widthMm + 2 * spec.bleedMm,
    docHeightMm: spec.heightMm + 2 * spec.bleedMm,
    margins: spec.fit === 'contain'
      ? { left: Math.max(0, -x), right: Math.max(0, x + w - W), top: Math.max(0, -y), bottom: Math.max(0, y + h - H) }
      : { left: 0, right: 0, top: 0, bottom: 0 },
    croppedShare: spec.fit === 'cover' ? 1 - (w * h) / (W * H) : 0,
    clipToArtwork: spec.fit === 'contain' && (Math.abs(w - W) > 1e-6 || Math.abs(h - H) > 1e-6),
  };
}

/** Pixelmaß nach round(mm / 25,4 × ppi) */
export const mmToPx = (mm: number, ppi: number) => Math.round((mm / 25.4) * ppi);

/** Speicherbedarf eines RGBA-Rasters in Bytes (ohne Kompression) */
export const rasterBytes = (w: number, h: number) => w * h * 4;

/** Grenzen gängiger Browser für Canvas-Flächen */
export const MAX_CANVAS_SIDE = 16384;
export const MAX_CANVAS_AREA = 268_435_456;

export function rasterFeasible(w: number, h: number): { ok: boolean; reason?: string } {
  if (w > MAX_CANVAS_SIDE || h > MAX_CANVAS_SIDE) return { ok: false, reason: `Eine Seite überschreitet ${MAX_CANVAS_SIDE.toLocaleString('de-DE')} Pixel.` };
  if (w * h > MAX_CANVAS_AREA) return { ok: false, reason: 'Die Pixelfläche überschreitet die Grenze des Browsers.' };
  return { ok: true };
}

export function orient(w: number, h: number, landscape: boolean): [number, number] {
  const a = Math.max(w, h);
  const b = Math.min(w, h);
  return landscape ? [a, b] : [b, a];
}
