import { describe, expect, it } from 'vitest';
import { composition } from '../../src/engine/generate';
import type { Scene } from '../../src/engine/scene';
import { KIND_IDS, scene, settings } from '../fixtures/helpers';

const AMOUNTS = [0, 25, 50, 75, 100];
const structIds = (s: Scene) => new Set(s.commands.filter((c) => c.layer.startsWith('aeste') || c.layer === 'verbindungen').map((c) => c.id));
const groupCircleMap = (s: Scene) => new Map(s.commands.filter((c) => c.kind === 'circle' && c.layer.startsWith('gruppen')).map((c) => [c.id, JSON.stringify(c)]));
const subset = (a: Set<string>, b: Set<string>) => [...a].every((x) => b.has(x));

describe('Ast- und Blütenmenge', () => {
  for (const kind of KIND_IDS) {
    it(`${kind}: Astmenge 0/25/50/75/100 aktiviert wachsende Teilmengen fester IDs`, () => {
      const sets = AMOUNTS.map((a) => structIds(scene(kind, {}, { branchAmount: a })));
      for (let i = 1; i < sets.length; i++) {
        expect(subset(sets[i - 1], sets[i]), `${AMOUNTS[i - 1]} ⊆ ${AMOUNTS[i]}`).toBe(true);
        expect(sets[i].size).toBeGreaterThanOrEqual(sets[i - 1].size);
      }
      expect(sets[4].size).toBeGreaterThan(sets[1].size);
    });

    it(`${kind}: Mittellinien des Skeletts hängen nicht von Ast- oder Blütenmenge ab`, () => {
      const a = composition(settings(kind, {}, { branchAmount: 10, bloomAmount: 5 }));
      const b = composition(settings(kind, {}, { branchAmount: 100, bloomAmount: 100 }));
      expect(a).toBe(b); // dieselbe gespeicherte Komposition
      const nodes = (c: typeof a) => JSON.stringify(c.skeletons.map((k) => k.nodes.map((n) => [n.x, n.y])));
      expect(nodes(a)).toBe(nodes(composition(JSON.parse(JSON.stringify(settings(kind, {}, { branchAmount: 55 })))))); 
    });

    it(`${kind}: Blütenmenge 0/25/50/75/100 – verankerte Gruppen bleiben unverändert`, () => {
      const maps = AMOUNTS.map((a) => groupCircleMap(scene(kind, {}, { bloomAmount: a })));
      expect(maps[0].size).toBe(0);
      for (let i = 1; i < maps.length; i++) {
        for (const [id, json] of maps[i - 1]) expect(maps[i].get(id), id).toBe(json);
        expect(maps[i].size).toBeGreaterThanOrEqual(maps[i - 1].size);
      }
      expect(maps[4].size).toBeGreaterThan(maps[1].size);
    });

    it(`${kind}: Blütenmenge 0 → keine dekorativen Kreise`, () => {
      const s = scene(kind, {}, { bloomAmount: 0 });
      const deco = s.commands.filter((c) => c.kind === 'circle' && c.layer !== 'hintergrund');
      expect(deco.length).toBe(0);
      expect(s.stats.groups).toBe(0);
      expect(s.notes.join(' ')).toMatch(/0 %/);
    });

    it(`${kind}: Astmenge 0 → nur Grundformen`, () => {
      const s = scene(kind, {}, { branchAmount: 0 });
      if (kind === 'sonne') {
        expect(s.commands.filter((c) => c.layer === 'verbindungen').length).toBe(0);
        expect(s.stats.groups).toBeGreaterThan(0); // die Kreisgruppen selbst sind die Grundform
      } else {
        const ids = [...structIds(s)];
        expect(ids.length).toBeGreaterThan(0);
        // nur Hauptadern bzw. Stämme (Generation 0, IDs ohne Abzweigknoten)
        for (const id of ids) expect(id, id).not.toMatch(/-n\d+/);
      }
    });
  }

  it('Blüten verschwinden mit ihren Ästen', () => {
    for (const kind of ['mineral', 'begegnung'] as const) {
      const comp = composition(settings(kind));
      const full = scene(kind, {}, { branchAmount: 100, bloomAmount: 100 });
      const low = scene(kind, {}, { branchAmount: 20, bloomAmount: 100 });
      const activeLow = new Set(low.commands.filter((c) => c.kind === 'polygon').map((c) => c.id.replace(/^ast-/, '')));
      for (const g of low.groups) {
        const seed = comp.seeds.find((x) => x.id === g.id)!;
        if (seed.anchor) expect(activeLow.has(seed.anchor), `${g.id} hängt an ${seed.anchor}`).toBe(true);
      }
      expect(low.groups.length).toBeLessThan(full.groups.length);
    }
  });

  it('Verzweigungstiefe 1 zeigt nur Generation 0', () => {
    for (const kind of ['mineral', 'begegnung'] as const) {
      const ids = [...structIds(scene(kind, {}, { depth: 1, branchAmount: 100 }))];
      for (const id of ids) expect(id).not.toMatch(/-n\d+/);
    }
  });

  it('angeheftete Gruppe bleibt bei geringerer Blütenmenge', () => {
    const full = scene('mineral', {}, { bloomAmount: 100 });
    const lowIds = new Set(scene('mineral', {}, { bloomAmount: 20 }).groups.map((g) => g.id));
    const candidate = full.groups.find((g) => !lowIds.has(g.id))!;
    const pinned = scene('mineral', { overrides: { [candidate.id]: { pinned: true } } }, { bloomAmount: 20 });
    expect(pinned.groups.some((g) => g.id === candidate.id)).toBe(true);
    const hidden = scene('mineral', { overrides: { [candidate.id]: { hidden: true } } }, { bloomAmount: 100 });
    expect(hidden.groups.some((g) => g.id === candidate.id)).toBe(false);
  });
});
