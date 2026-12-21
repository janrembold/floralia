import { describe, expect, it } from 'vitest';
import { BACKDROP_IDS, BACKDROP_LAYER } from '../../src/engine/backdrop';
import { geometryHash } from '../../src/engine/scene';
import { defaultProject, validateProject } from '../../src/state/project';
import { cmdClearance, makeClearance } from '../fixtures/geometry';
import { KIND_IDS, scene } from '../fixtures/helpers';

describe('Hintergrundfläche', () => {
  it('ohne Fläche bleibt das Bild unverändert', () => {
    for (const kind of KIND_IDS) {
      const s = scene(kind);
      expect(s.commands.some((c) => c.layer === BACKDROP_LAYER)).toBe(false);
      expect(s.layers.some((l) => l.id === BACKDROP_LAYER)).toBe(false);
    }
  });

  for (const kind of KIND_IDS) {
    for (const v of BACKDROP_IDS.filter((b) => b !== 'ohne')) {
      it(`${kind}: ${v} erzeugt eine eigene, unterste Ebene, deterministisch, Bahn frei`, () => {
        const a = scene(kind, { backdrop: v });
        const b = scene(kind, { backdrop: v });
        expect(geometryHash(a)).toBe(geometryHash(b));
        const fl = a.commands.filter((c) => c.layer === BACKDROP_LAYER);
        expect(fl.length).toBeGreaterThan(40);
        expect(a.layers[0].id).toBe(BACKDROP_LAYER);
        expect(a.layers[0].group).toBe('background');
        // Pflanzen unverändert
        const plain = scene(kind);
        const motif = (s: typeof a) => JSON.stringify(s.commands.filter((c) => c.layer !== BACKDROP_LAYER));
        expect(motif(a)).toBe(motif(plain));
        // freie Bahn bleibt frei
        const clear = makeClearance(a);
        for (const c of fl) expect(cmdClearance(c, clear), c.id).toBeGreaterThan(-0.6);
        // anderer Seed → andere Anordnung
        expect(geometryHash(scene(kind, { backdrop: v, seed: 5 }))).not.toBe(geometryHash(scene(kind, { backdrop: v, seed: 6 })));
      });
    }
  }

  it('ältere Projektdateien ohne Fläche laden weiterhin', () => {
    const p = JSON.parse(JSON.stringify(defaultProject('sonne')));
    delete p.settings.backdrop;
    delete p.settings.params.backdropAmount;
    const v = validateProject(p);
    expect(v.settings.backdrop).toBe('ohne');
    expect(v.settings.params.backdropAmount).toBe(60);
    p.settings.backdrop = 'quatsch';
    expect(() => validateProject(p)).toThrow();
  });
});
