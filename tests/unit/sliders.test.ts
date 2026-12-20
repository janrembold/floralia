import { describe, expect, it } from 'vitest';
import { debugMainGeometry } from '../../src/engine/studio';
import { STUDIO_DEFAULTS } from '../../src/engine/params';
import { bloomIds, byId, circles, polys, studio } from '../fixtures/helpers';

const SEEDS = [11, 1408, 4127, 77001];
const LEVELS = [0, 25, 50, 75, 100];

function distToPolyline(x: number, y: number, pts: number[]): number {
  let best = Infinity;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

describe('Astmenge', () => {
  for (const seed of SEEDS) {
    it(`Seed ${seed}: monoton, Teilmengen, stabile Positionen`, () => {
      const scenes = LEVELS.map((v) => studio({ seed }, { branchAmount: v }));
      const counts = scenes.map((s) => s.stats.activeBranches);
      for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
      // Bei 0 bleibt der Stamm (sichtbar als einziger Ast des Hauptgerüsts)
      expect(polys(scenes[0], 'branches').map((p) => p.id)).toEqual(['ast-b0']);
      expect(scenes[0].stats.activeBranches).toBe(1);
      for (let i = 1; i < scenes.length; i++) {
        const prev = byId(polys(scenes[i - 1], 'branches'));
        const next = byId(polys(scenes[i], 'branches'));
        for (const [id, p] of prev) {
          expect(next.has(id), id).toBe(true);
          expect((next.get(id) as typeof p).points).toEqual(p.points);
        }
      }
      // deutliche Zunahme zwischen 25 % und 75 %
      expect(counts[3]).toBeGreaterThan(counts[1] * 1.5);
    });
  }

  it('alle Kindäste beginnen exakt auf ihrem Elternast und erscheinen nur bei aktivem Elternast', () => {
    for (const seed of SEEDS) {
      for (const depth of [3, 5, 8]) {
        const geo = debugMainGeometry({ ...STUDIO_DEFAULTS, seed, params: { ...STUDIO_DEFAULTS.params, depth } });
        const map = new Map(geo.branches.map((b) => [b.id, b]));
        for (const b of geo.branches) {
          if (!b.parent) continue;
          const parent = map.get(b.parent)!;
          expect(distToPolyline(b.pts[0], b.pts[1], parent.pts), b.id).toBeLessThan(1e-9);
          expect(b.threshold).toBeGreaterThan(parent.threshold);
          expect(b.widths[0]).toBeLessThanOrEqual(parent.widths[0] + 1e-9);
        }
        // nur Stamm und explizite Randäste besitzen eine eigene Wurzel
        const roots = geo.branches.filter((b) => !b.parent).map((b) => b.id);
        expect(roots.every((id) => id === 'b0' || /^e\d$/.test(id))).toBe(true);
      }
    }
  });

  it('aktive Astpolygone haben stets einen aktiven Elternast in der Szene', () => {
    for (const seed of SEEDS) {
      for (const v of LEVELS) {
        const s = studio({ seed }, { branchAmount: v });
        const ids = new Set(polys(s, 'branches').map((p) => p.id));
        const geo = debugMainGeometry({ ...STUDIO_DEFAULTS, seed });
        for (const b of geo.branches) {
          if (ids.has('ast-' + b.id) && b.parent) {
            // Elternast kann außerhalb des Bildes liegen (gecullt), muss aber aktiv sein
            expect(b.threshold).toBeLessThan(v / 100);
          }
        }
      }
    }
  });
});

describe('Blütenmenge', () => {
  for (const seed of SEEDS) {
    it(`Seed ${seed}: monoton, Teilmengen, Positionsstabilität`, () => {
      const scenes = LEVELS.map((v) => studio({ seed }, { bloomAmount: v }));
      const counts = scenes.map((s) => s.stats.mainBlossoms);
      expect(counts[0]).toBe(0);
      expect(circles(scenes[0], 'blossoms').length).toBe(0);
      for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
      expect(counts[3]).toBeGreaterThan(counts[1] * 1.8);
      for (let i = 1; i < scenes.length; i++) {
        const a = bloomIds(scenes[i - 1]);
        const b = bloomIds(scenes[i]);
        for (const id of a) expect(b.has(id), id).toBe(true);
        const ca = byId(circles(scenes[i - 1], 'blossoms'));
        const cb = byId(circles(scenes[i], 'blossoms'));
        for (const [id, c] of ca) expect(cb.get(id)).toEqual(c);
      }
      // Astgerüst bleibt unberührt
      const p0 = JSON.stringify(polys(scenes[0], 'branches'));
      expect(JSON.stringify(polys(scenes[4], 'branches'))).toBe(p0);
    });
  }
});

describe('unabhängige Regler', () => {
  it('Blütengröße skaliert lokal um den stabilen Anker, Äste unverändert', () => {
    const a = studio({}, { bloomSize: 100 });
    const b = studio({}, { bloomSize: 150 });
    expect(JSON.stringify(polys(a, 'branches'))).toBe(JSON.stringify(polys(b, 'branches')));
    const cb = byId(circles(b, 'blossoms'));
    const groups = new Map<string, [typeof a.commands[number], typeof a.commands[number]][]>();
    for (const c of circles(a, 'blossoms')) {
      const d = cb.get(c.id);
      if (!d) continue;
      if (!groups.has(c.parent!)) groups.set(c.parent!, []);
      groups.get(c.parent!)!.push([c, d]);
    }
    expect(groups.size).toBeGreaterThan(50);
    for (const pairs of groups.values()) {
      const [[a0, b0]] = pairs as any;
      for (const [x, y] of pairs as any) {
        expect(y.r).toBeCloseTo(x.r * 1.5, 9);
        expect(y.cx - b0.cx).toBeCloseTo((x.cx - a0.cx) * 1.5, 7);
        expect(y.cy - b0.cy).toBeCloseTo((x.cy - a0.cy) * 1.5, 7);
      }
    }
  });

  it('Hintergrundebenen beeinflussen keine andere Ebene', () => {
    const base = studio();
    const noSmoke = studio({ showSmoke: false });
    const noSil = studio({ showSilhouette: false });
    const strongBg = studio({}, { background: 100, smoke: 100 });
    const other = (s: typeof base, skip: string[]) => JSON.stringify(s.commands.filter((c) => !skip.includes(c.layer)));
    expect(other(noSmoke, ['smoke'])).toBe(other(base, ['smoke']));
    expect(other(noSil, ['silhouette'])).toBe(other(base, ['silhouette']));
    expect(other(strongBg, ['smoke', 'silhouette'])).toBe(other(base, ['smoke', 'silhouette']));
    expect(JSON.stringify(noSmoke.commands.filter((c) => c.layer === 'silhouette'))).toBe(JSON.stringify(base.commands.filter((c) => c.layer === 'silhouette')));
  });

  it('Farbwahl ändert keine Positionen, Größen oder IDs', () => {
    const a = studio({ paletteId: 'wada-339' });
    const b = studio({ paletteId: 'tusche' });
    const geom = (s: typeof a) => JSON.stringify(s.commands.map((c) => (c.kind === 'circle' ? [c.id, c.cx, c.cy, c.r, c.strokeWidth] : c.kind === 'polygon' ? [c.id, c.points] : [c.id])));
    expect(geom(a)).toBe(geom(b));
  });
});
