import { describe, expect, it } from 'vitest';
import { PARAM_SPECS, visibleParams } from '../../src/engine/params';
import { geometryHash, type Scene } from '../../src/engine/scene';
import { KIND_IDS, scene } from '../fixtures/helpers';

const look = (s: Scene) => JSON.stringify(s.commands);
/** Lage je Objekt-ID (Mittelpunkte bzw. Punkte) – Radien dürfen sich am Freiraum mit der Strichbreite ändern */
const positions = (s: Scene) => new Map(s.commands.map((c) => [c.id, c.kind === 'circle' ? `${c.cx},${c.cy}` : c.kind === 'line' ? `${c.x1},${c.y1},${c.x2},${c.y2}` : c.points.join(',')]));
function samePositions(a: Scene, b: Scene) {
  const pa = positions(a), pb = positions(b);
  let common = 0;
  for (const [id, v] of pa) if (pb.has(id)) { common++; if (pb.get(id) !== v) return `${id} verschoben`; }
  return common > 0 ? '' : 'keine gemeinsamen Objekte';
}

describe('Jeder sichtbare Regler wirkt', () => {
  for (const kind of KIND_IDS) {
    const plain = scene(kind);
    for (const spec of visibleParams(kind)) {
      it(`${kind}: ${spec.key}`, () => {
        // Der Flächenregler wirkt nur, wenn eine Hintergrundfläche gewählt ist.
        const extra = spec.key === 'backdropAmount' ? { backdrop: 'nebel' as const } : {};
        const base = spec.key === 'backdropAmount' ? scene(kind, extra) : plain;
        const results = [spec.min, spec.max].map((v) => scene(kind, extra, { [spec.key]: v }));
        expect(results.some((r) => look(r) !== look(base)), 'Bild ändert sich').toBe(true);
        if (spec.geometric && !(kind === 'sonne' && (spec.key === 'trunkWidth' || spec.key === 'fineness'))) {
          expect(results.some((r) => geometryHash(r) !== geometryHash(base)), 'Geometrie ändert sich').toBe(true);
        }
        if (!spec.geometric) for (const r of results) expect(samePositions(base, r), 'Farbe/Linie verschiebt nichts').toBe('');
      });
    }
  }

  it('ausgeblendete Regler gibt es je Bildtyp', () => {
    expect(visibleParams('sonne').some((s) => s.key === 'depth')).toBe(false);
    expect(visibleParams('mineral').some((s) => s.key === 'opening')).toBe(false);
    expect(visibleParams('begegnung').some((s) => s.key === 'fieldRatio')).toBe(true);
    // Reglerbereiche laut Auftrag
    const r = Object.fromEntries(PARAM_SPECS.map((s) => [s.key, [s.min, s.max]]));
    expect(r).toMatchObject({
      branchAmount: [0, 100], depth: [1, 8], spread: [10, 85], irregularity: [0, 100], trunkWidth: [1, 16], fineness: [0, 100],
      bloomAmount: [0, 100], size: [25, 200], circlesPerGroup: [4, 60], innerRings: [0, 4], packingGap: [0, 30],
      strokeScale: [0, 250], accentShare: [0, 30], pathWidth: [2, 35], crop: [100, 250],
    });
  });
});
