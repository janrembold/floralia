import { describe, expect, it } from 'vitest';
import { generateScene } from '../../src/engine';
import { PALETTES } from '../../src/engine/palettes';
import { geometryHash } from '../../src/engine/scene';
import { buildSvg } from '../../src/render/exportFile';
import { defaultProject, parseProject, serializeProject } from '../../src/state/project';
import { studio } from '../fixtures/helpers';

const strip = (s: ReturnType<typeof studio>) => JSON.stringify(s.commands);

describe('Determinismus', () => {
  it('gleicher Zustand → identische geordnete IDs und Koordinaten (Doppelausführung)', () => {
    const a = studio();
    const b = studio();
    expect(strip(a)).toBe(strip(b));
    expect(a.commands.length).toBeGreaterThan(1000);
  });

  it('JSON-Rundreise des Projekts erzeugt dieselbe Szene', () => {
    const p = defaultProject();
    p.studio.seed = 9182;
    p.studio.params.nesting = 3;
    const back = parseProject(serializeProject(p));
    expect(back).toEqual(p);
    const s1 = generateScene({ mode: 'studio', studio: p.studio });
    const s2 = generateScene({ mode: 'studio', studio: back.studio });
    expect(strip(s1)).toBe(strip(s2));
  });

  it('Reload: neuer Modulzustand (Cache geleert) liefert dieselbe Szene', async () => {
    const a = strip(studio({ seed: 31 }));
    const { vi } = await import('vitest');
    vi.resetModules();
    const fresh = await import('../../src/engine/studio');
    const { STUDIO_DEFAULTS } = await import('../../src/engine/params');
    const b = JSON.stringify(fresh.generateStudio({ ...STUDIO_DEFAULTS, seed: 31 }).commands);
    expect(b).toBe(a);
  });

  it('alle zwölf Paletten haben für denselben Seed denselben Geometrie-Hash (Studio)', () => {
    const hashes = new Set(PALETTES.map((p) => geometryHash(studio({ paletteId: p.id }))));
    expect(hashes.size).toBe(1);
    const custom = geometryHash(studio({ paletteId: 'custom', customColors: ['#112233', '#445566', '#778899', '#aabbcc'] }));
    expect(hashes.has(custom)).toBe(true);
  });

  it('alle zwölf Paletten haben denselben Geometrie-Hash (Klassik)', () => {
    const hashes = new Set(PALETTES.map((_, i) => geometryHash(generateScene({ mode: 'classic', classic: { ...defaultProject().classic, palette: i } }))));
    expect(hashes.size).toBe(1);
  });

  it('Deckkraft ändert keine Geometrie', () => {
    expect(geometryHash(studio({}, { opacity: 10 }))).toBe(geometryHash(studio({}, { opacity: 95 })));
  });

  it('SVG ist byte-identisch und enthält keinen Zeitstempel', () => {
    const p = defaultProject();
    const a = buildSvg(p, generateScene({ mode: 'studio', studio: p.studio })).svg;
    const b = buildSvg(p, generateScene({ mode: 'studio', studio: p.studio })).svg;
    expect(a).toBe(b);
    expect(a).not.toMatch(/20\d\d-\d\d-\d\d|T\d\d:\d\d:\d\d|timestamp|Date/i);
  });

  it('keine Verwendung von Math.random in der Bildberechnung', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const dir = new URL('../../src/engine/', import.meta.url);
    for (const f of readdirSync(dir)) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      expect(src.includes('Math.random('), f).toBe(false);
    }
    for (const f of ['canvas.ts', 'svg.ts', 'printGeometry.ts', 'preflight.ts', 'output.ts', 'exportFile.ts']) {
      expect(readFileSync(new URL('../../src/render/' + f, import.meta.url), 'utf8').includes('Math.random(')).toBe(false);
    }
  });
});

describe('eindeutige IDs', () => {
  it('jede Befehls-ID ist in jeder Szene eindeutig', () => {
    for (const seed of [1, 2319, 4127, 55555]) {
      for (const nesting of [0, 2, 4]) {
        const s = studio({ seed }, { nesting, bloomAmount: 100, branchAmount: 100 });
        const ids = s.commands.map((c) => c.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });
});
