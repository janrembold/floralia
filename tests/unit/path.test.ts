import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import type { Aspect, Kind, Params, Settings } from '../../src/engine/params';
import type { Scene } from '../../src/engine/scene';
import { buildSvg } from '../../src/render/exportFile';
import { defaultProject } from '../../src/state/project';
import { cmdClearance, makeClearance } from '../fixtures/geometry';
import { KIND_IDS, scene, settings } from '../fixtures/helpers';

const TOL = 0.6;

function worst(s: Scene) {
  const clear = makeClearance(s);
  let min = Infinity;
  let id = '';
  for (const c of s.commands) {
    if (c.layer === 'hintergrund') continue;
    const d = cmdClearance(c, clear);
    if (d < min) { min = d; id = c.id; }
  }
  return { min, id };
}

const CASES: { name: string; over?: Partial<Settings>; params?: Partial<Params> }[] = [
  { name: 'Startwerte' },
  { name: 'schmalste Bahn (2 %)', params: { pathWidth: 2 } },
  { name: 'breiteste Bahn (35 %)', params: { pathWidth: 35 } },
  { name: 'hohe Dichte', params: { bloomAmount: 100, branchAmount: 100, circlesPerGroup: 60, innerRings: 4, edgeDensity: 100, size: 200, strokeScale: 250 } },
  { name: 'steile Kurve', over: { path: [{ x: 0.05, y: 0.1 }, { x: 0.5, y: 0.85 }, { x: 0.55, y: 0.15 }, { x: 0.95, y: 0.9 }] } },
  { name: 'zwei Punkte', over: { path: [{ x: 0.1, y: 0.9 }, { x: 0.9, y: 0.1 }] } },
  { name: 'Ausschnitt 250 %', params: { crop: 250 } },
];
const ASPECT_CASES: Aspect[] = ['16:9', '9:16', '1:1'];

describe('Freie Bahn: nichts ragt hinein', () => {
  for (const kind of KIND_IDS) {
    for (const c of CASES) {
      it(`${kind}: ${c.name}`, () => {
        const s = scene(kind, c.over ?? {}, c.params ?? {});
        const w = worst(s);
        expect(w.min, `${w.id} ragt ${(-w.min).toFixed(2)} E in die Bahn`).toBeGreaterThanOrEqual(-TOL);
        expect(s.stats.circles).toBeGreaterThan(0);
      });
    }
    for (const a of ASPECT_CASES) {
      it(`${kind}: Seitenverhältnis ${a}`, () => {
        const s = scene(kind, { aspect: a });
        const w = worst(s);
        expect(w.min, w.id).toBeGreaterThanOrEqual(-TOL);
      });
    }
  }

  it('Bahnbreite folgt dem Regler (Anteil der kurzen Seite)', () => {
    for (const kind of KIND_IDS) {
      const hw = (p: number) => {
        const g = scene(kind, {}, { pathWidth: p }).guides.path;
        const v: number[] = [];
        for (let i = 2; i < g.length; i += 3) v.push(g[i]);
        return v.reduce((a, b) => a + b, 0) / v.length;
      };
      expect(hw(30)).toBeGreaterThan(hw(5) * 3);
    }
  });

  it('gerenderte Maske: entlang der Bahnmitte bleibt das Papier frei (ohne Hintergrund)', () => {
    for (const kind of KIND_IDS as Kind[]) {
      const p = defaultProject(kind);
      p.settings = settings(kind, { showBackground: false });
      p.export = { ...p.export, bleedMm: 0, widthMm: p.settings.aspect === '3:4' ? 300 : 400, heightMm: p.settings.aspect === '3:4' ? 400 : 300 };
      const s = scene(kind, { showBackground: false });
      const svg = buildSvg(p, s, { embedProject: false }).svg;
      const W = 600;
      const img = new Resvg(svg, { fitTo: { mode: 'width', value: W } }).render();
      const px = img.pixels;
      const k = W / s.viewport.width;
      const paper = [1, 3, 5].map((i) => parseInt(s.paper.slice(i, i + 2), 16));
      const g = s.guides.path;
      let checked = 0, bad = 0;
      for (let i = 0; i < g.length; i += 3) {
        const x = Math.round(g[i] * k), y = Math.round(g[i + 1] * k);
        if (x < 2 || y < 2 || x >= W - 2 || y >= img.height - 2) continue;
        if (g[i + 2] * k < 3) continue;
        checked++;
        const o = (y * W + x) * 4;
        const diff = Math.max(...paper.map((c, j) => Math.abs(c - px[o + j])));
        if (diff > 6) bad++;
      }
      expect(checked, kind).toBeGreaterThan(20);
      expect(bad, kind).toBe(0);
      // Hilfslinien gelangen nie in den Export
      expect(svg).not.toMatch(/handle|guide|bahn-band|bahn-center|griff/i);
    }
  });
});
