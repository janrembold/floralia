import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generate } from '../../src/engine';
import { geometryHash } from '../../src/engine/scene';
import {
  defaultProject, historyReducer, initHistory, parseProject, parseProjectText, ProjectError, serializeProject, validateProject,
} from '../../src/state/project';
import { KIND_IDS, scene } from '../fixtures/helpers';

describe('Projektdatei', () => {
  for (const kind of KIND_IDS) {
    it(`${kind}: Rundreise speichern → laden ergibt dasselbe Bild`, () => {
      const p = defaultProject(kind);
      const ids = scene(kind).groups.map((g) => g.id);
      p.settings.path = [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.55 }, { x: 0.9, y: 0.7 }];
      p.settings.overrides = { [ids[0]]: { pinned: true, scale: 1.4 }, [ids[1]]: { hidden: true } };
      p.notes = 'Bahn bewusst flacher gelegt.';
      p.review[1] = { state: 'geprueft', comment: 'eigene Komposition' };
      p.variants.push({ id: 'v1', name: 'erste', settings: { ...p.settings, seed: 5 } });
      const back = parseProject(serializeProject(p));
      expect(back).toEqual(p);
      expect(geometryHash(generate({ settings: back.settings }))).toBe(geometryHash(generate({ settings: p.settings })));
    });

    it(`${kind}: alle Gruppen-IDs sind als Eingriff speicherbar`, () => {
      const p = defaultProject(kind);
      p.settings.overrides = Object.fromEntries(scene(kind).groups.map((g) => [g.id, { scale: 1.1 }]));
      expect(() => parseProject(serializeProject(p))).not.toThrow();
    });
  }

  it('beschädigte Dateien werden verständlich abgelehnt', () => {
    const good = JSON.parse(serializeProject(defaultProject('sonne')));
    const cases: [string, string | object][] = [
      ['kein JSON', '{"format": "floralia-projekt",'],
      ['leer', ''],
      ['falsches Format', { ...good, format: 'etwas' }],
      ['Schema 7', { ...good, schema: 7 }],
      ['NaN-Seed', { ...good, settings: { ...good.settings, seed: 'NaN' } }],
      ['Regler außerhalb', { ...good, settings: { ...good.settings, params: { ...good.settings.params, branchAmount: 300 } } }],
      ['sechs Bahnpunkte', { ...good, settings: { ...good.settings, path: Array.from({ length: 6 }, () => ({ x: 0.5, y: 0.5 })) } }],
      ['ein Bahnpunkt', { ...good, settings: { ...good.settings, path: [{ x: 0.5, y: 0.5 }] } }],
      ['falsche Farbe', { ...good, settings: { ...good.settings, customColors: ['red', '#000000', '#000000', '#000000', '#000000'] } }],
      ['unbekannte Palette', { ...good, settings: { ...good.settings, paletteId: 'xyz' } }],
      ['andere Geometrie', { ...good, algorithm: 'geo-1.0' }],
      ['Skalierung zu groß', { ...good, settings: { ...good.settings, overrides: { p1: { scale: 9 } } } }],
      ['Bildtyp unbekannt', { ...good, settings: { ...good.settings, kind: 'klassik' } }],
    ];
    for (const [name, c] of cases) {
      const text = typeof c === 'string' ? c : JSON.stringify(c);
      expect(() => parseProjectText(text), name).toThrow(ProjectError);
    }
  });

  it('Altprojekt (Schema 1) wird als Kopie übernommen und erklärt', () => {
    for (const f of ['referenzprojekt-studio.json', 'referenzprojekt-klassik.json', 'referenzprojekt-studio-wada-339.json']) {
      const text = readFileSync(`archiv/generator-1/outputs/${f}`, 'utf8');
      const r = parseProjectText(text);
      expect(r.migration, f).toBeDefined();
      expect(r.migration!.fromSchema).toBe(1);
      expect(r.migration!.adopted.length).toBeGreaterThan(0);
      expect(r.project.schema).toBe(2);
      expect(r.project.migratedFrom).toBeDefined();
      expect(() => validateProject(JSON.parse(serializeProject(r.project)))).not.toThrow();
      // lokaler Speicher akzeptiert Altprojekte nicht stillschweigend
      expect(() => parseProject(text)).toThrow(ProjectError);
      // Quelle unverändert
      expect(readFileSync(`archiv/generator-1/outputs/${f}`, 'utf8')).toBe(text);
    }
    const kl = parseProjectText(readFileSync('archiv/generator-1/outputs/referenzprojekt-klassik.json', 'utf8'));
    expect(kl.migration!.dropped.join(' ')).toMatch(/Klassik/);
  });

  it('Verlauf: Zug ergibt einen Eintrag, Rückgängig/Wiederholen', () => {
    const p0 = defaultProject('mineral');
    let h = initHistory(p0);
    for (let v = 10; v <= 50; v += 10) h = historyReducer(h, { type: 'preview', project: { ...p0, settings: { ...p0.settings, params: { ...p0.settings.params, branchAmount: v } } } });
    h = historyReducer(h, { type: 'commit' });
    expect(h.past.length).toBe(1);
    expect(h.present.settings.params.branchAmount).toBe(50);
    h = historyReducer(h, { type: 'set', project: { ...h.present, settings: { ...h.present.settings, paletteId: 'madeira' } } });
    expect(h.past.length).toBe(2);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.settings.paletteId).toBe('turmalin');
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.settings.params.branchAmount).toBe(p0.settings.params.branchAmount);
    h = historyReducer(h, { type: 'redo' });
    expect(h.present.settings.params.branchAmount).toBe(50);
  });

  it('Palettenwechsel behält manuelle Eingriffe', () => {
    const p = defaultProject('begegnung');
    p.settings.emphasis = { x: 0.3, y: 0.6 };
    p.settings.overrides = { 'paar1-a': { scale: 1.5 } };
    const q = { ...p, settings: { ...p.settings, paletteId: 'alexandrit' } };
    expect(q.settings.emphasis).toEqual(p.settings.emphasis);
    const a = generate({ settings: p.settings }), b = generate({ settings: q.settings });
    expect(geometryHash(a)).toBe(geometryHash(b));
  });
});
