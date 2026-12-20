import { describe, expect, it } from 'vitest';
import { CLASSIC_DEFAULTS, generateClassic, type ClassicSettings } from '../../src/engine/classic';
import { runReference, sceneToOps, type Op } from '../fixtures/referenceHarness';

function compare(settings: ClassicSettings) {
  const ref = runReference(settings);
  const refDraw = ref.ops.filter((o) => o.t === 'line' || o.t === 'fill' || o.t === 'stroke');
  const scene = generateClassic(settings);
  const ours = sceneToOps(scene);
  let firstMismatch = -1;
  let maxDev = 0;
  const n = Math.min(refDraw.length, ours.length);
  for (let i = 0; i < n; i++) {
    const a = refDraw[i] as any;
    const b = ours[i] as any;
    for (const k of Object.keys(a)) {
      if (typeof a[k] === 'number') {
        const d = Math.abs(a[k] - b[k]);
        maxDev = Math.max(maxDev, d);
        if (!(d <= 1e-9) && firstMismatch < 0) firstMismatch = i;
      } else if (a[k] !== b[k] && firstMismatch < 0) firstMismatch = i;
    }
  }
  const refCircles = refDraw.filter((o) => o.t === 'fill').length;
  const paper = ref.ops.find((o): o is Extract<Op, { t: 'paper' }> => o.t === 'paper')!.style;
  return { ref, refDraw, ours, scene, firstMismatch, maxDev, refCircles, paper };
}

describe('Klassik entspricht der HTML-Referenz', () => {
  for (const seed of [2317, 2319, 2324]) {
    it(`Seed ${seed}, Kamelie, Startwerte`, () => {
      const r = compare({ ...CLASSIC_DEFAULTS, seed });
      expect(r.ours.length).toBe(r.refDraw.length);
      expect(r.firstMismatch).toBe(-1);
      expect(r.scene.stats.circles).toBe(r.refCircles);
      expect(r.scene.paper).toBe(r.paper);
      // Kreiszahl der Referenz-Anzeige (de-DE formatiert) gegen die Szene
      expect(r.ref.info).toBe(r.scene.stats.circles.toLocaleString('de-DE') + ' Kreise im Motiv');
    });
  }

  it('Seed 2319 Startwerte: Zahl der Kreisoperationen wird aus der Referenz gemessen', () => {
    const r = compare({ ...CLASSIC_DEFAULTS });
    // Der Wert wird nicht in den Generator geschrieben, sondern hier aus der Referenz abgelesen.
    expect(r.refCircles).toBe(r.scene.stats.circles);
    expect(r.ref.info).toMatch(/^17\.152 Kreise/);
  });

  for (const palette of [4, 7, 10, 11]) {
    it(`Wada-Palette Index ${palette}, Seed 2319`, () => {
      const r = compare({ ...CLASSIC_DEFAULTS, palette });
      expect(r.ours.length).toBe(r.refDraw.length);
      expect(r.firstMismatch).toBe(-1);
      expect(r.scene.paper).toBe(r.paper);
    });
  }

  it('abweichende Regler: Dichte 100, Größe 180, Deckkraft 100, Hintergrund 100, Ausschnitt 170, Indigo', () => {
    const r = compare({ seed: 99, palette: 1, density: 100, size: 180, alpha: 100, depth: 100, zoom: 170 });
    expect(r.ours.length).toBe(r.refDraw.length);
    expect(r.firstMismatch).toBe(-1);
    const tr = r.ref.ops.filter((o) => o.t === 'transform');
    expect(tr).toContainEqual({ t: 'transform', v: [1, 1.7, 1.7] });
    expect(r.scene.transform.scale).toBe(1.7);
    expect(r.scene.transform.tx).toBeCloseTo(600 - 600 * 1.7, 9);
    expect(r.scene.transform.ty).toBeCloseTo(380 - 380 * 1.7, 9);
  });

  it('Hintergrund 0 lässt die Hintergrundebenen aus', () => {
    const r = compare({ ...CLASSIC_DEFAULTS, depth: 0, palette: 3 });
    expect(r.ours.length).toBe(r.refDraw.length);
    expect(r.firstMismatch).toBe(-1);
  });
});
