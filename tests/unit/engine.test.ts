import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generate } from '../../src/engine';
import { composition, GENERATOR_VERSION } from '../../src/engine/generate';
import { KINDS } from '../../src/engine/params';
import { PALETTES } from '../../src/engine/palettes';
import { assertFiniteScene, geometryHash } from '../../src/engine/scene';
import { KIND_IDS, scene, settings } from '../fixtures/helpers';

describe('Generator 2 – Grundeigenschaften', () => {
  it('trägt eine neue Generatorversion', () => {
    expect(GENERATOR_VERSION.startsWith('2.')).toBe(true);
  });

  for (const kind of KIND_IDS) {
    it(`${kind}: gleicher Zustand → identische Szene (auch nach Cache-Verlust)`, () => {
      const a = scene(kind);
      const b = generate({ settings: JSON.parse(JSON.stringify(settings(kind))) });
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      assertFiniteScene(a);
      expect(a.stats.circles).toBeGreaterThan(100);
    });

    it(`${kind}: Palettenwechsel verschiebt keine Koordinate`, () => {
      const base = geometryHash(scene(kind));
      for (const p of [...PALETTES.filter((x) => x.kind === 'gem'), PALETTES.find((x) => x.kind === 'wada')!]) {
        expect(geometryHash(scene(kind, { paletteId: p.id })), p.id).toBe(base);
      }
      expect(geometryHash(scene(kind, { paletteId: 'custom', customColors: ['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff'] }))).toBe(base);
    });

    it(`${kind}: Seeds 41, 817, 6021 ergeben verschiedene Kompositionen`, () => {
      const h = [41, 817, 6021].map((seed) => geometryHash(scene(kind, { seed })));
      expect(new Set(h).size).toBe(3);
    });
  }

  it('Bildtypen haben eigene Startpaletten und Formate', () => {
    expect(KINDS.map((k) => [k.palette, k.aspect])).toEqual([['turmalin', '4:3'], ['mondstein', '4:3'], ['saphir-kupfer', '3:4']]);
    const b = composition(settings('begegnung'));
    expect(b.H).toBeGreaterThan(b.W);
    expect(b.skeletons.length).toBe(2);
    expect(composition(settings('sonne')).skeletons.length).toBe(0);
  });

  it('Sonnenstand: kein Stamm, Verbindungslinien als Kurven', () => {
    const s = scene('sonne');
    expect(s.commands.some((c) => c.kind === 'polygon')).toBe(false);
    expect(s.commands.some((c) => c.layer === 'verbindungen' && c.kind === 'curve')).toBe(true);
  });

  it('Mineralgarten: 3–5 Adern, Facetten nur in wenigen großen Inseln, abschaltbar', () => {
    const comp = composition(settings('mineral'));
    const roots = comp.skeletons[0].branches.filter((b) => b.gen === 0);
    expect(roots.length).toBeGreaterThanOrEqual(3);
    expect(roots.length).toBeLessThanOrEqual(5);
    const s = scene('mineral');
    const facetGroups = new Set(s.commands.filter((c) => c.layer === 'facetten').map((c) => c.parent));
    expect(facetGroups.size).toBeGreaterThan(0);
    expect(facetGroups.size).toBeLessThanOrEqual(4);
    expect(scene('mineral', { facets: false }).commands.some((c) => c.layer === 'facetten')).toBe(false);
  });

  it('Begegnung: zwei Felder mit unterschiedlicher Dichte, keine Spiegelung', () => {
    const s = scene('begegnung');
    const a = s.commands.filter((c) => c.layer === 'aeste-a').length;
    const b = s.commands.filter((c) => c.layer === 'aeste-b').length;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
    expect(a).not.toBe(b);
    const pairs = s.groups.filter((g) => g.id.startsWith('paar'));
    expect(pairs.length).toBeGreaterThanOrEqual(4);
  });

  it('Seed B wirkt nur auf das zweite Feld', () => {
    const s1 = scene('begegnung');
    const s2 = scene('begegnung', { seedB: 1234 });
    const idsA = (s: typeof s1) => JSON.stringify(s.commands.filter((c) => c.layer === 'aeste-a').map((c) => c.kind === 'polygon' ? c.points.slice(0, 6) : 0));
    expect(idsA(s1)).toBe(idsA(s2));
    expect(geometryHash(s1)).not.toBe(geometryHash(s2));
  });
});

describe('Herkunft und Laufzeit', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
  const src = files('src').filter((f) => /\.(ts|tsx|css|html)$/.test(f));

  it('Engine verwendet kein Math.random', () => {
    for (const f of src.filter((x) => x.includes('/engine/') || x.includes('/state/'))) {
      expect(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''), f).not.toMatch(/Math\.random/);
    }
  });

  it('keine alten Koordinatentabellen, Referenzbilder oder Archivimporte im Quelltext', () => {
    for (const f of src) {
      const t = readFileSync(f, 'utf8');
      expect(t, f).not.toMatch(/archiv\/|floralia-referenz|reference\/|\.(png|jpe?g|webp)['"]/);
      expect(t, f).not.toMatch(/\b17[.,]?152\b/);
      expect(t, f).not.toMatch(/from ['"].*\/(classic|studio|skeleton|blossoms)['"]/);
    }
  });
});
