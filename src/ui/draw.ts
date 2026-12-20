import type { Scene } from '../engine/scene';
import { renderSceneToCanvas } from '../render/canvas';
import { computeLayout } from '../render/printGeometry';

/** Zeichnet die ganze Motivfläche einer Szene in eine Leinwand (Vorschau, Vorschaubilder). */
export function drawScene(c: HTMLCanvasElement, scene: Scene, cssWidth: number, opts: { gray?: boolean; dpr?: number } = {}) {
  const dpr = opts.dpr ?? Math.min(2, window.devicePixelRatio || 1);
  const cssHeight = (cssWidth * scene.viewport.height) / scene.viewport.width;
  const pw = Math.max(1, Math.round(cssWidth * dpr));
  const ph = Math.max(1, Math.round(cssHeight * dpr));
  if (c.width !== pw) c.width = pw;
  if (c.height !== ph) c.height = ph;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  const layout = computeLayout(scene, { widthMm: scene.viewport.width, heightMm: scene.viewport.height, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
  renderSceneToCanvas(scene, { ctx, pixelWidth: pw, pixelHeight: ph }, { layout, transparent: false }, { grayscale: opts.gray });
}
