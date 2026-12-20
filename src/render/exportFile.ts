import { PALETTES, paletteLabel } from '../engine/palettes';
import type { Scene } from '../engine/scene';
import { resolvePalette } from '../engine/studio';
import { exportFileName, serializeProject, type Project } from '../state/project';
import { computeLayout, type PrintLayout } from './printGeometry';
import { sceneToSvg, type SvgResult } from './svg';

/** Baut die Exportdatei aus Projekt und exakt passender Szene – gemeinsam für App, Skripte und Tests. */
export function exportLayout(project: Project, scene: Scene): PrintLayout {
  const e = project.export;
  const focus = project.mode === 'studio' ? { focusX: project.studio.focusX, focusY: project.studio.focusY } : { focusX: 0.5, focusY: 0.5 };
  return computeLayout(scene, { widthMm: e.widthMm, heightMm: e.heightMm, bleedMm: e.bleedMm, fit: e.fit, ...focus });
}

export function describe(project: Project): { title: string; description: string } {
  const e = project.export;
  const studio = project.mode === 'studio';
  const pal = studio ? resolvePalette(project.studio) : PALETTES[project.classic.palette];
  const seed = studio ? project.studio.seed : project.classic.seed;
  const title = `Floralia ${studio ? 'Studio' : 'Klassik'} · Seed ${seed} · ${paletteLabel(pal)}`;
  const description =
    `Generative botanische Kreisstudie. Endformat ${e.widthMm} × ${e.heightMm} mm, Beschnitt ${e.bleedMm} mm je Seite, ` +
    `${e.fit === 'cover' ? 'füllend beschnitten' : 'vollständig eingepasst'}, ${e.transparent ? 'transparenter Hintergrund' : 'mit Papierfläche'}. ` +
    'Farben als sRGB-Hexwerte; keine Farbverbindlichkeit für den Druck. Generatorversion ' + project.generatorVersion + '.';
  return { title, description };
}

export function buildSvg(project: Project, scene: Scene, opts: { embedProject?: boolean } = {}): SvgResult & { filename: string; layout: PrintLayout } {
  const layout = exportLayout(project, scene);
  const e = project.export;
  const res = sceneToSvg(
    scene,
    { layout, transparent: e.transparent, minStrokeMm: e.minStrokeFix ? e.thresholdMm : 0 },
    { ...describe(project), project: opts.embedProject === false ? undefined : serializeProject(project) },
  );
  return { ...res, filename: exportFileName(project, 'svg', { w: e.widthMm, h: e.heightMm, bleed: e.bleedMm }), layout };
}
