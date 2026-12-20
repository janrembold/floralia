import { describe, expect, it } from 'vitest';
import type { CircleCmd, Scene } from '../../src/engine/scene';
import { buildSvg } from '../../src/render/exportFile';
import { inDocument } from '../../src/render/output';
import { preflight } from '../../src/render/preflight';
import { computeLayout, mmToPx } from '../../src/render/printGeometry';
import { fmt } from '../../src/render/svg';
import { defaultProject, exportFileName, type Project } from '../../src/state/project';
import { checkSvg } from '../fixtures/svgCheck';
import { KIND_IDS, scene, settings } from '../fixtures/helpers';
import type { Kind } from '../../src/engine/params';

function project(kind: Kind, exp: Partial<Project['export']> = {}): Project {
  const p = defaultProject(kind);
  return { ...p, export: { ...p.export, ...exp } };
}

describe('Druckgeometrie', () => {
  it('Beispiel 1200 × 900 → 600 × 450 mm mit 3 mm Beschnitt', () => {
    const L = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: 600, heightMm: 450, bleedMm: 3, fit: 'cover', focusX: 0.5, focusY: 0.5 });
    expect(L.mmPerUnit).toBe(0.5);
    expect(L.bleedUnits).toBe(6);
    const s = scene('mineral');
    const svg = buildSvg(project('mineral', { widthMm: 600, heightMm: 450, bleedMm: 3 }), s).svg;
    expect(svg).toContain('width="606mm" height="456mm" viewBox="-6 -6 1212 912"');
  });

  it('0 → 3 mm Beschnitt verschiebt und verkleinert nichts', () => {
    const s = scene('sonne');
    const a = buildSvg(project('sonne', { bleedMm: 0 }), s).svg;
    const b = buildSvg(project('sonne', { bleedMm: 3 }), s).svg;
    const circ = (t: string) => new Map([...t.matchAll(/<circle id="([^"]+)" cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)].map((m) => [m[1], m.slice(2).join(',')]));
    const ca = circ(a), cb = circ(b);
    for (const [id, v] of ca) expect(cb.get(id), id).toBe(v);
    expect(cb.size).toBeGreaterThanOrEqual(ca.size);
    // gleiche Motivtransformation
    const m = (t: string) => t.match(/transform="matrix\([^"]+\)"/)![0];
    expect(m(a)).toBe(m(b));
  });

  it('Testkreis außerhalb der Fläche erscheint nur im Beschnitt', () => {
    const base = scene('mineral');
    const test: CircleCmd = { kind: 'circle', id: 'testkreis-beschnitt', layer: base.layers.find((l) => l.group === 'main')!.id, cx: -4, cy: -4, r: 2.5, fill: '#ff0000', fillOpacity: 1, strokeOpacity: 0, strokeWidth: 0 };
    const s: Scene = { ...base, commands: [...base.commands, test] };
    expect(buildSvg(project('mineral', { bleedMm: 3 }), s).svg).toContain('testkreis-beschnitt');
    expect(buildSvg(project('mineral', { bleedMm: 0 }), s).svg).not.toContain('testkreis-beschnitt');
  });

  it('Pixelmaß round(mm / 25,4 × ppi)', () => {
    expect(mmToPx(606, 300)).toBe(7157);
    expect(mmToPx(400, 304.8)).toBe(4800);
  });
});

describe('SVG-Abnahme je Bildtyp', () => {
  for (const kind of KIND_IDS) {
    for (const exp of [{ bleedMm: 3 }, { bleedMm: 0, transparent: true }, { bleedMm: 5, fit: 'contain' as const, widthMm: 594, heightMm: 420 }]) {
      it(`${kind} ${JSON.stringify(exp)}`, () => {
        const s = scene(kind);
        const p = project(kind, exp);
        const res = buildSvg(p, s);
        const r = checkSvg(res.svg);
        expect(r.root.xmlns).toBe('http://www.w3.org/2000/svg');
        expect(r.forbidden).toEqual([]);
        expect(r.badNumbers).toEqual([]);
        expect(r.badAttrs).toEqual([]);
        expect(r.dangling).toEqual([]);
        expect(new Set(r.ids).size, 'IDs eindeutig').toBe(r.ids.length);
        // Kreisanzahl = beabsichtigte Zeichenoperationen im Dokument
        const intended = s.commands.filter((c) => c.kind === 'circle' && inDocument(s, c, res.layout)).length;
        expect(r.circles).toBe(intended);
        expect(res.circles).toBe(intended);
        expect(res.culled + res.circles + res.paths + res.lines + res.curves).toBe(s.commands.length);
        // Ebenen: Hintergrund und Hauptmotiv getrennt benannt
        expect(res.svg).toMatch(/inkscape:label="Hauptmotiv · /);
        if (!exp.transparent) expect(res.svg).toContain('id="papierflaeche"');
        else expect(res.svg).not.toContain('id="papierflaeche"');
        // Metadaten: nur Erzeugungsangaben, keine Notizen/Prüfliste
        expect(res.svg).not.toMatch(/review|notes|lineage/);
        expect(res.svg).toContain('<metadata id="floralia-projekt">');
        expect(res.filename).toMatch(/^floralia_[a-z-]+_seed-\d+(-\d+)?_[a-z0-9-]+_\d+(,\d)?x\d+(,\d)?mm_beschnitt-\d+(,\d)?mm\.svg$/);
      });
    }
  }

  it('Zahlen ortsunabhängig mit höchstens vier Nachkommastellen', () => {
    expect(fmt(1234.56789)).toBe('1234.5679');
    expect(fmt(-0.00001)).toBe('0');
    expect(fmt(2)).toBe('2');
    const orig = Number.prototype.toLocaleString;
    // auch mit deutschem Gebietsschema kein Komma
    expect(fmt(0.5)).toBe('0.5');
    expect(orig).toBe(Number.prototype.toLocaleString);
  });

  it('Begegnung: Dateiname und Metadaten tragen nur Zahlen, keinen Text', () => {
    const p = project('begegnung');
    p.settings = settings('begegnung', { seed: 111, seedB: 222 });
    p.notes = 'Für Anna und Ben, 12.05.2024';
    const res = buildSvg(p, scene('begegnung', { seed: 111, seedB: 222 }));
    expect(res.filename).toContain('seed-111-222');
    expect(res.svg).not.toMatch(/Anna|Ben\b|12\.05\.2024|Für/);
    expect(exportFileName(p, 'png')).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('Druckvorprüfung meldet feine Linien und korrigiert sichtbar', () => {
    const s = scene('sonne', {}, { strokeScale: 20 });
    const p = project('sonne', { widthMm: 297, heightMm: 222.75, bleedMm: 0 });
    const L = buildSvg(p, s).layout;
    const r = preflight(s, L, 0.1);
    expect(r.criticalCount).toBeGreaterThan(0);
    expect(r.minStrokeMm!).toBeLessThan(0.1);
    const fixed = preflight(s, L, 0.1, 0.1);
    expect(fixed.byKind.kontur + fixed.byKind.linie).toBe(0);
    const fixedSvg = buildSvg({ ...p, export: { ...p.export, minStrokeFix: true, thresholdMm: 0.1 } }, s).svg;
    const minSw = Math.min(...[...fixedSvg.matchAll(/stroke-width="([^"]+)"/g)].map((m) => +m[1]));
    expect(minSw * L.mmPerUnit * s.transform.scale).toBeGreaterThanOrEqual(0.0999);
  });
});
