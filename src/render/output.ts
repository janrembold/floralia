import type { DrawCmd, Scene } from '../engine/scene';
import type { PrintLayout } from './printGeometry';

/** Gemeinsame Ausgabeoptionen für Canvas und SVG. */
export interface OutputOptions {
  layout: PrintLayout;
  transparent: boolean;
  /** Mindeststrichkorrektur: sichtbare Verbreiterung zu dünner Linien (nur im Export, nie im Original) */
  minStrokeMm?: number;
}

/** Sichtbarkeit im Ausgabedokument (inklusive Konturbreite) – identisch für Canvas und SVG. */
export function cmdBounds(c: DrawCmd): [number, number, number, number] {
  if (c.kind === 'circle') {
    const e = c.r + (c.stroke ? c.strokeWidth / 2 : 0);
    return [c.cx - e, c.cy - e, c.cx + e, c.cy + e];
  }
  if (c.kind === 'line') {
    const e = c.strokeWidth / 2;
    return [Math.min(c.x1, c.x2) - e, Math.min(c.y1, c.y2) - e, Math.max(c.x1, c.x2) + e, Math.max(c.y1, c.y2) + e];
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  // Bézier-Kontrollpunkte umschließen die Kurve (konvexe Hülle)
  for (let i = 0; i < c.points.length; i += 2) {
    const x = c.points[i];
    const y = c.points[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const e = c.kind === 'curve' ? c.strokeWidth / 2 : 0;
  return [minX - e, minY - e, maxX + e, maxY + e];
}

/** Liegt das Objekt (nach Motivtransformation) zumindest teilweise im Dokument? */
export function inDocument(scene: Scene, c: DrawCmd, layout: PrintLayout): boolean {
  const t = scene.transform;
  const [x0, y0, x1, y1] = cmdBounds(c);
  const X0 = x0 * t.scale + t.tx;
  const X1 = x1 * t.scale + t.tx;
  const Y0 = y0 * t.scale + t.ty;
  const Y1 = y1 * t.scale + t.ty;
  let vx0 = layout.viewBox.x;
  let vy0 = layout.viewBox.y;
  let vx1 = vx0 + layout.viewBox.width;
  let vy1 = vy0 + layout.viewBox.height;
  if (layout.clipToArtwork) {
    vx0 = Math.max(vx0, 0);
    vy0 = Math.max(vy0, 0);
    vx1 = Math.min(vx1, scene.viewport.width);
    vy1 = Math.min(vy1, scene.viewport.height);
  }
  return X1 > vx0 && X0 < vx1 && Y1 > vy0 && Y0 < vy1;
}

/** Mindeststrichkorrektur in logischen Einheiten der Szene (vor Motivtransformation). */
export function minStrokeUnits(scene: Scene, opts: OutputOptions): number {
  if (!opts.minStrokeMm) return 0;
  return opts.minStrokeMm / (opts.layout.mmPerUnit * scene.transform.scale);
}

/** Zusatzkontur, mit der ein zu schmales Astpolygon auf Mindestbreite gebracht wird. */
export function polygonCorrection(minWidth: number, minUnits: number): number {
  return minUnits > minWidth ? minUnits - minWidth : 0;
}
