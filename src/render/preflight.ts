import type { Scene } from '../engine/scene';
import { inDocument } from './output';
import type { PrintLayout } from './printGeometry';

/**
 * Druckvorprüfung: schmalste sichtbare Kontur in Millimetern nach allen
 * Transformationen (Motivzoom × Druckmaßstab), sehr feine Astpolygone und
 * sehr kleine Kreise. Verändert die Szene nicht.
 */

export interface CriticalItem {
  id: string;
  kind: 'kontur' | 'ast' | 'linie' | 'kreis';
  valueMm: number;
  /** Position im Endformat, normalisiert 0–1 (kann im Beschnitt leicht außerhalb liegen) */
  u: number;
  v: number;
}

export interface PreflightReport {
  thresholdMm: number;
  minStrokeMm: number | null;
  minBranchMm: number | null;
  minCircleDiameterMm: number | null;
  critical: CriticalItem[];
  criticalCount: number;
  byKind: Record<CriticalItem['kind'], number>;
}

export function preflight(scene: Scene, layout: PrintLayout, thresholdMm: number, minStrokeMm = 0): PreflightReport {
  const k = layout.mmPerUnit * scene.transform.scale;
  const t = scene.transform;
  const pos = (x: number, y: number) => {
    const X = x * t.scale + t.tx;
    const Y = y * t.scale + t.ty;
    return { u: (X - layout.trim.x) / layout.trim.width, v: (Y - layout.trim.y) / layout.trim.height };
  };
  let minStroke = Infinity;
  let minBranch = Infinity;
  let minCircle = Infinity;
  const critical: CriticalItem[] = [];
  const byKind = { kontur: 0, ast: 0, linie: 0, kreis: 0 };
  const add = (item: CriticalItem) => {
    byKind[item.kind]++;
    if (critical.length < 2000) critical.push(item);
  };
  for (const c of scene.commands) {
    if (!inDocument(scene, c, layout)) continue;
    if (c.kind === 'circle') {
      const visibleFill = c.fill && c.fillOpacity > 0;
      const visibleStroke = c.stroke && c.strokeWidth > 0 && c.strokeOpacity > 0;
      if (!visibleFill && !visibleStroke) continue;
      if (visibleStroke) {
        const w = Math.max(c.strokeWidth * k, minStrokeMm);
        minStroke = Math.min(minStroke, w);
        if (w < thresholdMm) add({ id: c.id, kind: 'kontur', valueMm: w, ...pos(c.cx, c.cy) });
      }
      const d = 2 * c.r * k;
      minCircle = Math.min(minCircle, d);
      if (d < thresholdMm) add({ id: c.id, kind: 'kreis', valueMm: d, ...pos(c.cx, c.cy) });
    } else if (c.kind === 'curve') {
      if (c.strokeOpacity <= 0) continue;
      const w = Math.max(c.strokeWidth * k, minStrokeMm);
      minStroke = Math.min(minStroke, w);
      if (w < thresholdMm) add({ id: c.id, kind: 'linie', valueMm: w, ...pos(c.points[0], c.points[1]) });
    } else if (c.kind === 'line') {
      if (c.strokeOpacity <= 0) continue;
      const w = Math.max(c.strokeWidth * k, minStrokeMm);
      minStroke = Math.min(minStroke, w);
      if (w < thresholdMm) add({ id: c.id, kind: 'linie', valueMm: w, ...pos((c.x1 + c.x2) / 2, (c.y1 + c.y2) / 2) });
    } else {
      if (c.fillOpacity <= 0) continue;
      const w = Math.max(c.minWidth * k, minStrokeMm);
      minBranch = Math.min(minBranch, w);
      if (w < thresholdMm) add({ id: c.id, kind: 'ast', valueMm: w, ...pos(c.points[0], c.points[1]) });
    }
  }
  const fin = (v: number) => (Number.isFinite(v) ? v : null);
  return {
    thresholdMm,
    minStrokeMm: fin(minStroke),
    minBranchMm: fin(minBranch),
    minCircleDiameterMm: fin(minCircle),
    critical,
    criticalCount: byKind.kontur + byKind.ast + byKind.linie + byKind.kreis,
    byKind,
  };
}
