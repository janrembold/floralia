import type { Scene } from '../engine/scene';
import { toGray } from '../engine/palettes';
import { inDocument, minStrokeUnits, polygonCorrection, type OutputOptions } from './output';

/**
 * Canvas-2D-Renderer. Liest dieselbe Szene, dieselbe Druckgeometrie und
 * dieselbe Sichtbarkeitsprüfung wie der SVG-Serializer.
 * Funktioniert mit jedem Kontext, der die CanvasRenderingContext2D-Schnittstelle bietet.
 */
export interface CanvasTarget {
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  pixelWidth: number;
  pixelHeight: number;
}

/** Nur Vorschau: Graustufen gleicher OKLab-Helligkeit zur Beurteilung der Komposition. Nie im Export. */
export interface ViewOptions {
  grayscale?: boolean;
}

export function renderSceneToCanvas(scene: Scene, target: CanvasTarget, opts: OutputOptions, view: ViewOptions = {}): void {
  const { ctx, pixelWidth, pixelHeight } = target;
  const grayCache = new Map<string, string>();
  const col = (c: string) => {
    if (!view.grayscale) return c;
    let g = grayCache.get(c);
    if (!g) grayCache.set(c, (g = toGray(c)));
    return g;
  };
  const vb = opts.layout.viewBox;
  const kx = pixelWidth / vb.width;
  const ky = pixelHeight / vb.height;
  const minUnits = minStrokeUnits(scene, opts);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, pixelWidth, pixelHeight);
  ctx.setTransform(kx, 0, 0, ky, -vb.x * kx, -vb.y * ky);
  if (!opts.transparent) {
    ctx.fillStyle = col(scene.paper);
    ctx.fillRect(vb.x, vb.y, vb.width, vb.height);
  }
  const t = scene.transform;
  for (const layer of scene.layers) {
    ctx.save();
    if (opts.layout.clipToArtwork) {
      ctx.beginPath();
      ctx.rect(0, 0, scene.viewport.width, scene.viewport.height);
      ctx.clip();
    }
    ctx.transform(t.scale, 0, 0, t.scale, t.tx, t.ty);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of scene.commands) {
      if (c.layer !== layer.id) continue;
      if (!inDocument(scene, c, opts.layout)) continue;
      if (c.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
        if (c.fill) {
          ctx.fillStyle = col(c.fill);
          ctx.globalAlpha = Math.min(1, Math.max(0, c.fillOpacity));
          ctx.fill();
        }
        if (c.stroke && c.strokeWidth > 0) {
          ctx.strokeStyle = col(c.stroke);
          ctx.lineWidth = Math.max(c.strokeWidth, minUnits);
          ctx.globalAlpha = Math.min(1, Math.max(0, c.strokeOpacity));
          ctx.stroke();
        }
      } else if (c.kind === 'line') {
        ctx.beginPath();
        ctx.moveTo(c.x1, c.y1);
        ctx.lineTo(c.x2, c.y2);
        ctx.strokeStyle = col(c.stroke);
        ctx.lineWidth = Math.max(c.strokeWidth, minUnits);
        ctx.globalAlpha = Math.min(1, Math.max(0, c.strokeOpacity));
        ctx.stroke();
      } else if (c.kind === 'curve') {
        const p = c.points;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i + 5 < p.length + 0; i += 6) ctx.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]);
        ctx.strokeStyle = col(c.stroke);
        ctx.lineWidth = Math.max(c.strokeWidth, minUnits);
        ctx.globalAlpha = Math.min(1, Math.max(0, c.strokeOpacity));
        ctx.stroke();
      } else {
        const p = c.points;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        ctx.closePath();
        ctx.fillStyle = col(c.fill);
        ctx.globalAlpha = Math.min(1, Math.max(0, c.fillOpacity));
        ctx.fill('nonzero');
        const extra = polygonCorrection(c.minWidth, minUnits);
        if (extra > 0) {
          ctx.strokeStyle = col(c.fill);
          ctx.lineWidth = extra;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
