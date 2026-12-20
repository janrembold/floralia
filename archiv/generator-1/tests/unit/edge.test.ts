import { describe, expect, it } from 'vitest';
import { generateScene } from '../../src/engine';
import { assertFiniteScene } from '../../src/engine/scene';
import { BudgetError } from '../../src/engine/studio';
import { ASPECTS } from '../../src/engine/params';
import { CLASSIC_DEFAULTS } from '../../src/engine/classic';
import { circles, studio } from '../fixtures/helpers';

describe('Grenzfälle', () => {
  it('maximaler Detailgrad: gültige Szene oder verständliche Budgetmeldung – kein Absturz', () => {
    const t0 = Date.now();
    let outcome = '';
    try {
      const s = studio({}, { depth: 8, nesting: 4, circlesPerBloom: 40, bloomAmount: 100, branchAmount: 100, bloomSize: 200, sizeSpread: 100, spread: 85, irregularity: 100, fineness: 100 });
      assertFiniteScene(s);
      outcome = `ok ${s.stats.circles}`;
    } catch (e) {
      expect(e).toBeInstanceOf(BudgetError);
      expect((e as Error).message).toMatch(/Kreise|Äste/);
      outcome = 'budget';
    }
    expect(outcome).not.toBe('');
    expect(Date.now() - t0).toBeLessThan(30000);
  });

  it('Startwerte mit Tiefe 8 bleiben unter dem Budget', () => {
    const s = studio({}, { depth: 8 });
    assertFiniteScene(s);
  });

  it('leere Blütenebene', () => {
    const s = studio({}, { bloomAmount: 0 });
    expect(circles(s, 'blossoms').length).toBe(0);
    expect(circles(s, 'foreground').length).toBe(0);
    expect(s.notes.join(' ')).toMatch(/keine Vordergrundblüten/);
  });

  it('100 % reine Konturen und 0 % Konturstärke: Erklärung statt unsichtbarem Mindestwert', () => {
    const s = studio({}, { outlineShare: 100, strokeScale: 0 });
    const bl = circles(s, 'blossoms');
    expect(bl.length).toBeGreaterThan(0);
    expect(bl.every((c) => !c.fill && !c.stroke)).toBe(true);
    expect(s.notes.join(' ')).toMatch(/reine Konturen/);
  });

  it('reine Konturen: echte Ringe mit fill="none"', () => {
    const s = studio({}, { outlineShare: 100 });
    const bl = circles(s, 'blossoms');
    expect(bl.every((c) => !c.fill && c.stroke && c.strokeWidth > 0)).toBe(true);
  });

  it('stummgeschalteter Hintergrund', () => {
    const s = studio({ showSmoke: false, showSilhouette: false });
    expect(s.commands.some((c) => c.layer === 'smoke' || c.layer === 'silhouette')).toBe(false);
    const z = studio({}, { background: 0 });
    expect(z.commands.some((c) => c.layer === 'smoke' || c.layer === 'silhouette')).toBe(false);
  });

  it('alle Formate und beide Formatmodi: endliche Zahlen, gültige Radien, Kreise bleiben Kreise', () => {
    for (const a of ASPECTS) {
      for (const compose of ['neu', 'beschnitt'] as const) {
        const s = studio({ aspect: a.id, compose });
        assertFiniteScene(s);
        expect(s.viewport.width / s.viewport.height).toBeCloseTo(a.ratio, 1);
        expect(s.stats.mainBlossoms).toBeGreaterThan(20);
      }
    }
  });

  it('Bildausschnitt mit verschobenem Zentrum', () => {
    const s = studio({ focusX: 0.1, focusY: 0.9 }, { crop: 250 });
    assertFiniteScene(s);
    expect(s.transform.scale).toBe(2.5);
    expect(s.transform.tx).toBeCloseTo(0, 9);
  });

  it('Klassik bei extremen Reglern', () => {
    for (const over of [{ density: 0 }, { density: 100, size: 180 }, { depth: 0 }, { zoom: 250 }, { alpha: 0 }]) {
      assertFiniteScene(generateScene({ mode: 'classic', classic: { ...CLASSIC_DEFAULTS, ...over } }));
    }
  });

  it('viele Seeds ohne Fehler', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const variant of ['weite-krone', 'seitlicher-zweig', 'haengender-garten'] as const) {
        const s = studio({ seed: seed * 7919, variant });
        assertFiniteScene(s);
      }
    }
  });
});
