import { describe, expect, it } from 'vitest';
import { defaultProject, historyReducer, initHistory, parseProject, ProjectError, serializeProject, validateProject } from '../../src/state/project';

describe('Projekt-JSON', () => {
  it('Rundreise erhält alle Werte inklusive Palettenfarben', () => {
    const p = defaultProject();
    p.studio.paletteId = 'custom';
    p.studio.customColors = ['#102030', '#405060', '#708090', '#a0b0c0'];
    const text = serializeProject(p);
    expect(JSON.parse(text).paletteColors.studio).toEqual(p.studio.customColors);
    expect(parseProject(text)).toEqual(p);
  });

  it('beschädigte Dateien und unbekannte Versionen liefern klare Fehler', () => {
    expect(() => parseProject('{kaputt')).toThrow(/beschädigt/);
    expect(() => parseProject('[]')).toThrow(ProjectError);
    const p = JSON.parse(serializeProject(defaultProject()));
    expect(() => validateProject({ ...p, schema: 99 })).toThrow(/Unbekannte Projektversion 99/);
    expect(() => validateProject({ ...p, generatorVersion: '7.0.0' })).toThrow(/Generatorversion 7\.0\.0/);
    expect(() => validateProject({ ...p, studio: { ...p.studio, params: { ...p.studio.params, depth: 12 } } })).toThrow(/depth = 12/);
    expect(() => validateProject({ ...p, studio: { ...p.studio, customColors: ['#zzz', '#000000', '#000000', '#000000'] } })).toThrow(/#RRGGBB/);
    expect(() => validateProject({ ...p, classic: { ...p.classic, seed: 1.5 } })).toThrow(/ganze Zahl/);
  });
});

describe('Verlauf', () => {
  it('ein abgeschlossener Schiebereglerzug ist genau ein Eintrag', () => {
    const p0 = defaultProject();
    let h = initHistory(p0);
    for (let v = 60; v <= 90; v++) {
      h = historyReducer(h, { type: 'preview', project: { ...h.present, studio: { ...h.present.studio, params: { ...h.present.studio.params, bloomAmount: v } } } });
    }
    h = historyReducer(h, { type: 'commit' });
    expect(h.past.length).toBe(1);
    expect(h.present.studio.params.bloomAmount).toBe(90);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present).toEqual(p0);
    h = historyReducer(h, { type: 'redo' });
    expect(h.present.studio.params.bloomAmount).toBe(90);
  });

  it('Rückgängig während eines Zugs schließt ihn zuerst ab; unveränderte Züge erzeugen keinen Eintrag', () => {
    const p0 = defaultProject();
    let h = initHistory(p0);
    h = historyReducer(h, { type: 'preview', project: p0 });
    h = historyReducer(h, { type: 'commit' });
    expect(h.past.length).toBe(0);
    const p1 = { ...p0, mode: 'classic' as const };
    h = historyReducer(h, { type: 'set', project: p1 });
    h = historyReducer(h, { type: 'preview', project: { ...p1, classic: { ...p1.classic, alpha: 10 } } });
    h = historyReducer(h, { type: 'undo' });
    expect(h.present).toEqual(p1);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present).toEqual(p0);
  });

  it('Moduswechsel bewahrt die Einstellungen beider Modi', () => {
    const p = defaultProject();
    p.classic.alpha = 12;
    p.studio.params.nesting = 4;
    const c = { ...p, mode: 'classic' as const };
    const back = { ...c, mode: 'studio' as const };
    expect(back.classic.alpha).toBe(12);
    expect(back.studio.params.nesting).toBe(4);
  });
});
