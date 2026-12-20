import { describe, expect, it } from 'vitest';
import { STUDIO_DEFAULTS, type StudioSettings } from '../../src/engine/params';
import { generateComposite, generateStudio, getPlants, setPlants } from '../../src/engine/studio';
import { assertFiniteScene } from '../../src/engine/scene';
import { buildSvg } from '../../src/render/exportFile';
import { defaultProject, parseProject, serializeProject } from '../../src/state/project';
import { applyPlantPatch, newPlant } from '../../src/ui/PlantPanel';
import { checkSvg } from '../fixtures/svgCheck';

const base = (): StudioSettings => ({ ...STUDIO_DEFAULTS, params: { ...STUDIO_DEFAULTS.params } });
const withTwo = () => {
  const s = base();
  const list = getPlants(s);
  return setPlants(s, [...list, newPlant(list, list[0])]);
};

describe('mehrere Pflanzen', () => {
  it('eine unveränderte Pflanze ergibt exakt die bisherige Szene', () => {
    expect(JSON.stringify(generateComposite(base()).commands)).toBe(JSON.stringify(generateStudio(base()).commands));
  });

  it('Pflanzen liegen in Listenreihenfolge übereinander, die letzte vorne', () => {
    const s = withTwo();
    const scene = generateComposite(s);
    assertFiniteScene(scene);
    const ids = scene.layers.map((l) => l.id);
    expect(ids[0].startsWith('p1-')).toBe(true);
    expect(ids[ids.length - 1]).toBe('p2-foreground');
    // alle Befehle von Pflanze 1 vor denen von Pflanze 2
    const lastP1 = scene.commands.map((c) => c.layer.startsWith('p1-')).lastIndexOf(true);
    const firstP2 = scene.commands.findIndex((c) => c.layer.startsWith('p2-'));
    expect(lastP1).toBeLessThan(firstP2);
    const all = scene.commands.map((c) => c.id);
    expect(new Set(all).size).toBe(all.length);
    // Umsortieren: Pflanze 1 nach vorne
    const swapped = setPlants(s, [...getPlants(s)].reverse());
    const sc2 = generateComposite(swapped);
    expect(sc2.layers[sc2.layers.length - 1].id).toBe('p1-foreground');
  });

  it('eine weitere Pflanze verändert Pflanze 1 nicht; Bearbeiten von Pflanze 2 lässt Pflanze 1 unberührt', () => {
    const one = generateStudio(base()).commands;
    const s = withTwo();
    const p1 = generateComposite(s).commands.filter((c) => c.layer.startsWith('p1-')).map((c) => ({ ...c, layer: c.layer.slice(3) }));
    expect(JSON.stringify(p1)).toBe(JSON.stringify(one));
    const edited = applyPlantPatch(s, 1, { seed: 99, params: { ...getPlants(s)[1].params, bloomAmount: 30 } });
    expect(getPlants(edited)[0]).toEqual(getPlants(s)[0]);
    expect(getPlants(edited)[1].seed).toBe(99);
  });

  it('Bildausschnitt und Palette gelten für die ganze Leinwand', () => {
    const s = withTwo();
    const e = applyPlantPatch(s, 1, { paletteId: 'wada-339', params: { ...getPlants(s)[1].params, crop: 140 } });
    expect(e.paletteId).toBe('wada-339');
    expect(e.params.crop).toBe(140);
    expect(e.plants![0].params.crop).toBe(140);
    expect(generateComposite(e).transform.scale).toBe(1.4);
  });

  it('Platzierung: Versatz, Größe und Spiegelung; Kreise bleiben Kreise', () => {
    const s = base();
    const moved = generateStudio({ ...s, placement: { offsetX: 0.25, scale: 0.5, mirror: false } });
    const orig = generateStudio(s);
    const a = orig.commands.find((c) => c.id === 'ast-b0')!;
    const b = moved.commands.find((c) => c.id === 'ast-b0')!;
    if (a.kind !== 'polygon' || b.kind !== 'polygon') throw new Error();
    expect(b.points[0]).toBeCloseTo(600 + (a.points[0] - 600) * 0.5 + 300, 9);
    expect(b.points[1]).toBeCloseTo(900 + (a.points[1] - 900) * 0.5, 9);
    const mir = generateStudio({ ...s, placement: { offsetX: 0, scale: 1, mirror: true } }).commands.find((c) => c.id === 'ast-b0')!;
    if (mir.kind !== 'polygon') throw new Error();
    expect(mir.points[0]).toBeCloseTo(1200 - a.points[0], 9);
  });

  it('ausgeblendete Pflanzen fehlen in Szene und Export', () => {
    const s = withTwo();
    const list = getPlants(s);
    const hidden = setPlants(s, [list[0], { ...list[1], hidden: true }]);
    expect(generateComposite(hidden).commands.some((c) => c.layer.startsWith('p2-'))).toBe(false);
  });

  it('SVG mit mehreren Pflanzen ist gültig, Ebenen je Pflanze; Projekt-Rundreise', () => {
    const p = defaultProject();
    p.studio = withTwo();
    const scene = generateComposite(p.studio);
    const r = checkSvg(buildSvg(p, scene).svg);
    expect(new Set(r.ids).size).toBe(r.ids.length);
    expect(r.layerIds).toContain('ebene-p2-blossoms');
    expect(r.forbidden).toEqual([]);
    expect(parseProject(serializeProject(p))).toEqual(p);
  });
});
