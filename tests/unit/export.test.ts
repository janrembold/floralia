import { describe, expect, it } from 'vitest';
import { generateScene } from '../../src/engine';
import type { Scene } from '../../src/engine/scene';
import { buildSvg } from '../../src/render/exportFile';
import { inDocument } from '../../src/render/output';
import { preflight } from '../../src/render/preflight';
import { computeLayout, mmToPx } from '../../src/render/printGeometry';
import { fmt, escapeXml, sceneToSvg } from '../../src/render/svg';
import { defaultProject, type Project } from '../../src/state/project';
import { checkSvg } from '../fixtures/svgCheck';

const sceneOf = (p: Project): Scene => generateScene(p.mode === 'classic' ? { mode: 'classic', classic: p.classic } : { mode: 'studio', studio: p.studio });

function expectValid(svg: string, scene: Scene, project: Project) {
  const r = checkSvg(svg);
  expect(r.root.xmlns).toBe('http://www.w3.org/2000/svg');
  expect(new Set(r.ids).size).toBe(r.ids.length);
  expect(r.forbidden).toEqual([]);
  expect(r.badNumbers).toEqual([]);
  expect(r.dangling).toEqual([]);
  expect(r.badAttrs).toEqual([]);
  // Kreiszahl = für die Ausgabe vorgesehene Kreisoperationen (unabhängig nachgezählt)
  const layout = computeLayout(scene, { widthMm: project.export.widthMm, heightMm: project.export.heightMm, bleedMm: project.export.bleedMm, fit: project.export.fit, focusX: project.studio.focusX, focusY: project.studio.focusY });
  const expected = scene.commands.filter((c) => c.kind === 'circle' && inDocument(scene, c, layout)).length;
  expect(r.circles).toBe(expected);
  return r;
}

describe('Druckgeometrie', () => {
  it('Rechenbeispiel 1200 × 900 → 600 × 450 mm mit 3 mm Beschnitt', () => {
    const L = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: 600, heightMm: 450, bleedMm: 3, fit: 'cover', focusX: 0.5, focusY: 0.5 });
    expect(L.mmPerUnit).toBe(0.5);
    expect(L.bleedUnits).toBe(6);
    expect(L.viewBox).toEqual({ x: -6, y: -6, width: 1212, height: 912 });
    expect(L.trim).toEqual({ x: 0, y: 0, width: 1200, height: 900 });
    expect(L.docWidthMm).toBe(606);
    expect(L.docHeightMm).toBe(456);
  });

  it('0 → 3 mm Beschnitt verschiebt und verkleinert den Inhalt im Endformat nicht', () => {
    for (const [w, h] of [[600, 450], [297, 420], [841, 594]]) {
      const a = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: w, heightMm: h, bleedMm: 0, fit: 'cover', focusX: 0.3, focusY: 0.6 });
      const b = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: w, heightMm: h, bleedMm: 3, fit: 'cover', focusX: 0.3, focusY: 0.6 });
      expect(b.trim).toEqual(a.trim);
      expect(b.mmPerUnit).toBe(a.mmPerUnit);
    }
  });

  it('Einpassen zeigt Ränder, füllendes Beschneiden nutzt einen Faktor für beide Achsen', () => {
    const c = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: 297, heightMm: 420, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
    expect(c.mmPerUnit).toBeCloseTo(297 / 1200, 12);
    expect(c.margins.top).toBeGreaterThan(0);
    expect(c.margins.top).toBeCloseTo(c.margins.bottom, 9);
    expect(c.clipToArtwork).toBe(true);
    const v = computeLayout({ viewport: { width: 1200, height: 900 } }, { widthMm: 297, heightMm: 420, bleedMm: 0, fit: 'cover', focusX: 0.5, focusY: 0.5 });
    expect(v.mmPerUnit).toBeCloseTo(420 / 900, 12);
    expect(v.trim.width / v.trim.height).toBeCloseTo(297 / 420, 12);
  });

  it('Pixelberechnung round(mm / 25,4 × ppi)', () => {
    expect(mmToPx(600, 300)).toBe(7087);
    expect(mmToPx(406.4, 300)).toBe(4800);
  });
});

describe('SVG-Export', () => {
  it('Klassik Seed 2319 ohne Beschnitt: Maße, Namespace, Kreise', () => {
    const p = defaultProject();
    p.mode = 'classic';
    p.export = { ...p.export, widthMm: 600, heightMm: 450, bleedMm: 0 };
    const scene = sceneOf(p);
    const res = buildSvg(p, scene);
    const r = expectValid(res.svg, scene, p);
    expect(r.root.width).toBe('600mm');
    expect(r.root.height).toBe('450mm');
    expect(r.root.viewBox).toBe('0 0 1200 900');
    expect(res.filename).toBe('floralia_klassik_seed-2319_kamelie_600x450mm_beschnitt-0mm.svg');
  });

  it('Studio Wada 339 mit 3 mm Beschnitt: width 606mm, viewBox -6 -6 1212 912', () => {
    const p = defaultProject();
    p.studio.paletteId = 'wada-339';
    const scene = sceneOf(p);
    const res = buildSvg(p, scene);
    const r = expectValid(res.svg, scene, p);
    expect(r.root.width).toBe('606mm');
    expect(r.root.height).toBe('456mm');
    expect(r.root.viewBox).toBe('-6 -6 1212 912');
    expect(res.svg).toMatch(/<rect id="papierflaeche" x="-6" y="-6" width="1212" height="912"/);
    // Hintergrund und Hauptbaum sind getrennte Ebenen
    expect(r.layerIds).toEqual(['ebene-papier', 'ebene-silhouette', 'ebene-smoke', 'ebene-branches', 'ebene-blossoms', 'ebene-foreground']);
    // Objekte im Beschnitt werden gezeichnet
    expect(res.svg).toMatch(/<circle [^>]*cx="-\d/);
  });

  it('Testkreis außerhalb des Endformats im Beschnitt bleibt erhalten, außerhalb des Dokuments entfällt', () => {
    const p = defaultProject();
    const scene = sceneOf(p);
    const probe = (cx: number, r: number, sw = 0) => ({ kind: 'circle' as const, id: 'testkreis', layer: 'blossoms' as const, cx, cy: 450, r, fill: '#ff0000', fillOpacity: 1, stroke: sw ? '#000000' : undefined, strokeOpacity: 1, strokeWidth: sw });
    const withProbe = (c: ReturnType<typeof probe>) => ({ ...scene, commands: [...scene.commands, c] });
    const L = computeLayout(scene, { widthMm: 600, heightMm: 450, bleedMm: 3, fit: 'cover', focusX: 0.5, focusY: 0.5 });
    // r = 2 bei cx = -5 → reicht von -7 bis -3, also in den Beschnitt (-6 … 0)
    expect(sceneToSvg(withProbe(probe(-5, 2)), { layout: L, transparent: false }, { title: 't', description: 'd' }).svg).toContain('id="testkreis"');
    // vollständig außerhalb des Dokuments (bis -6): -9 ± 2 → entfällt
    expect(sceneToSvg(withProbe(probe(-9, 2)), { layout: L, transparent: false }, { title: 't', description: 'd' }).svg).not.toContain('id="testkreis"');
    // Konturbreite zählt beim Culling: -9 ± (2 + 3) → reicht bis -4 hinein
    expect(sceneToSvg(withProbe(probe(-9, 2, 6)), { layout: L, transparent: false }, { title: 't', description: 'd' }).svg).toContain('id="testkreis"');
    // Ein Kreis mit r = 20 hat nach dem Druck 20 mm Durchmesser
    expect(2 * 20 * L.mmPerUnit).toBe(20);
  });

  it('transparenter Hintergrund entfernt nur die Papierfläche', () => {
    const p = defaultProject();
    const scene = sceneOf(p);
    const a = buildSvg(p, scene);
    const b = buildSvg({ ...p, export: { ...p.export, transparent: true } }, scene);
    expect(b.svg).not.toContain('papierflaeche');
    expect(b.circles).toBe(a.circles);
    expect(b.paths).toBe(a.paths);
    expectValid(b.svg, scene, p);
  });

  it('Hochformat und Einpassen: Clip-Referenz gültig, Kreise korrekt gezählt', () => {
    const p = defaultProject();
    p.export = { ...p.export, widthMm: 420, heightMm: 594, bleedMm: 5, fit: 'contain' };
    const scene = sceneOf(p);
    const res = buildSvg(p, scene);
    const r = expectValid(res.svg, scene, p);
    expect(r.refs).toContain('floralia-motivflaeche');
    expect(r.root.width).toBe('430mm');
    expect(r.root.height).toBe('604mm');
  });

  it('Hochformat-Motiv (3:4, neu komponiert) im passenden Endformat', () => {
    const p = defaultProject();
    p.studio.aspect = '3:4';
    p.export = { ...p.export, widthMm: 450, heightMm: 600, bleedMm: 3, fit: 'cover' };
    const scene = sceneOf(p);
    expect(scene.viewport).toEqual({ width: 900, height: 1200 });
    const r = expectValid(buildSvg(p, scene).svg, scene, p);
    expect(r.root.viewBox).toBe('-6 -6 912 1212');
  });

  it('Zahlenformat locale-unabhängig, mindestens vier Nachkommastellen, kein -0', () => {
    expect(fmt(1.23456789)).toBe('1.2346');
    expect(fmt(-0.00001)).toBe('0');
    expect(fmt(12)).toBe('12');
    expect(fmt(0.5)).toBe('0.5');
    expect(() => fmt(NaN)).toThrow();
  });

  it('XML-Escaping für Titel, Beschreibung und Metadaten', () => {
    expect(escapeXml('Kaki & Schiefer <"x">\u0001')).toBe('Kaki &amp; Schiefer &lt;&quot;x&quot;&gt;');
    const p = defaultProject();
    p.studio.paletteId = 'wada-241';
    const res = buildSvg(p, sceneOf(p));
    expect(res.svg).toContain('Kaki &amp; Schiefer');
    checkSvg(res.svg);
  });

  it('Mindeststrichkorrektur ist sichtbar im Export, verändert aber die Szene nicht', () => {
    const p = defaultProject();
    p.export = { ...p.export, widthMm: 297, heightMm: 210 * (297 / 280), minStrokeFix: true, thresholdMm: 0.15, fit: 'contain' };
    const scene = sceneOf(p);
    const before = JSON.stringify(scene.commands);
    const L = computeLayout(scene, { widthMm: 297, heightMm: 222.75, bleedMm: 0, fit: 'contain', focusX: 0.5, focusY: 0.5 });
    const raw = preflight(scene, L, 0.15);
    const fixed = preflight(scene, L, 0.15, 0.15);
    expect(raw.criticalCount).toBeGreaterThan(0);
    expect(fixed.byKind.kontur + fixed.byKind.ast + fixed.byKind.linie).toBe(0);
    buildSvg(p, scene);
    expect(JSON.stringify(scene.commands)).toBe(before);
  });
});
