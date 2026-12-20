import type { DrawCmd, Scene } from '../../src/engine/scene';

/**
 * Unabhängige Abstandsprüfung zur freien Bahn: nutzt nur die exportierte
 * Hilfsgeometrie (Mittellinie mit halber Breite je Stützpunkt), nicht den
 * Generatorcode. Liefert Abstand zur Mittellinie minus lokaler halber Breite.
 */
export function makeClearance(scene: Scene) {
  const g = scene.guides.path;
  const n = g.length / 3;
  return (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i + 1 < n; i++) {
      const ax = g[i * 3], ay = g[i * 3 + 1], ah = g[i * 3 + 2];
      const bx = g[i * 3 + 3], by = g[i * 3 + 4], bh = g[i * 3 + 5];
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) - (ah + (bh - ah) * t);
      if (d < best) best = d;
    }
    return best;
  };
}

/** Kleinster Abstand eines gezeichneten Objekts zum Bahnrand (negativ = ragt hinein). */
export function cmdClearance(c: DrawCmd, clear: (x: number, y: number) => number): number {
  if (c.kind === 'circle') return clear(c.cx, c.cy) - c.r - (c.stroke && c.strokeWidth > 0 ? c.strokeWidth / 2 : 0);
  if (c.kind === 'line') {
    let m = Infinity;
    for (let i = 0; i <= 8; i++) m = Math.min(m, clear(c.x1 + ((c.x2 - c.x1) * i) / 8, c.y1 + ((c.y2 - c.y1) * i) / 8));
    return m - c.strokeWidth / 2;
  }
  if (c.kind === 'polygon') {
    let m = Infinity;
    for (let i = 0; i < c.points.length; i += 2) m = Math.min(m, clear(c.points[i], c.points[i + 1]));
    return m;
  }
  const p = c.points;
  let m = Infinity;
  let x0 = p[0], y0 = p[1];
  for (let i = 2; i + 5 < p.length + 0; i += 6) {
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, u = 1 - t;
      const x = u * u * u * x0 + 3 * u * u * t * p[i] + 3 * u * t * t * p[i + 2] + t * t * t * p[i + 4];
      const y = u * u * u * y0 + 3 * u * u * t * p[i + 1] + 3 * u * t * t * p[i + 3] + t * t * t * p[i + 5];
      m = Math.min(m, clear(x, y));
    }
    x0 = p[i + 4];
    y0 = p[i + 5];
  }
  return m - c.strokeWidth / 2;
}
