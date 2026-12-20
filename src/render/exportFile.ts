import { KINDS } from '../engine/params';
import { paletteLabel, resolvePalette } from '../engine/palettes';
import type { Scene } from '../engine/scene';
import { exportFileName, generationRecord, type Project } from '../state/project';
import { computeLayout, type PrintLayout } from './printGeometry';
import { sceneToSvg, type SvgResult } from './svg';

/** Baut die Exportdatei aus Projekt und exakt passender Szene – gemeinsam für App, Skripte und Tests. */
export function exportLayout(project: Project, scene: Scene): PrintLayout {
  const e = project.export;
  return computeLayout(scene, {
    widthMm: e.widthMm, heightMm: e.heightMm, bleedMm: e.bleedMm, fit: e.fit,
    focusX: project.settings.focusX, focusY: project.settings.focusY,
  });
}

export function describe(project: Project): { title: string; description: string } {
  const e = project.export;
  const s = project.settings;
  const pal = resolvePalette(s.paletteId, s.customColors);
  const kind = KINDS.find((k) => k.id === s.kind)!;
  const seed = s.kind === 'begegnung' ? `${s.seed} / ${s.seedB}` : String(s.seed);
  const title = `Floralia · ${kind.label} · Seed ${seed} · ${paletteLabel(pal)}`;
  const description =
    `Generative Kreisgrafik (${kind.label}). Endformat ${e.widthMm} × ${e.heightMm} mm, Beschnitt ${e.bleedMm} mm je Seite, ` +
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
    { ...describe(project), project: opts.embedProject === false ? undefined : generationRecord(project) },
  );
  return { ...res, filename: exportFileName(project, 'svg', { w: e.widthMm, h: e.heightMm, bleed: e.bleedMm }), layout };
}
