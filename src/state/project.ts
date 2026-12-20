import { CLASSIC_DEFAULTS, CLASSIC_LIMITS, type ClassicSettings } from '../engine/classic';
import { HEX_RE } from '../engine/color';
import { PALETTES } from '../engine/palettes';
import { ASPECTS, MAX_PLANTS, PARAM_SPECS, STUDIO_DEFAULTS, VARIANTS, type Placement, type StudioSettings } from '../engine/params';
import { STUDIO_PRNG_VERSION } from '../engine/random';
import { resolvePalette } from '../engine/studio';
import { MAX_BLEED_MM, MAX_FORMAT_MM, MIN_FORMAT_MM, type Fit } from '../render/printGeometry';

/** Validierbares JSON-Projekt. */

export const PROJECT_FORMAT = 'floralia-projekt';
export const PROJECT_SCHEMA = 1;
export const GENERATOR_VERSION = '1.1.0';

export type Mode = 'classic' | 'studio';

export interface ExportSettings {
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  fit: Fit;
  transparent: boolean;
  thresholdMm: number;
  minStrokeFix: boolean;
  ppi: number;
  showTrim: boolean;
  lockAspect: boolean;
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  schema: number;
  generatorVersion: string;
  prng: string;
  mode: Mode;
  classic: ClassicSettings;
  studio: StudioSettings;
  export: ExportSettings;
  /** Informativ: tatsächliche Farben der aktiven Paletten */
  paletteColors?: { classic: string[]; studio: string[] };
}

export const EXPORT_DEFAULTS: ExportSettings = {
  widthMm: 600,
  heightMm: 450,
  bleedMm: 3,
  fit: 'cover',
  transparent: false,
  thresholdMm: 0.1,
  minStrokeFix: false,
  ppi: 300,
  showTrim: true,
  lockAspect: true,
};

export function defaultProject(): Project {
  return {
    format: PROJECT_FORMAT,
    schema: PROJECT_SCHEMA,
    generatorVersion: GENERATOR_VERSION,
    prng: STUDIO_PRNG_VERSION,
    mode: 'studio',
    classic: { ...CLASSIC_DEFAULTS },
    studio: { ...STUDIO_DEFAULTS, customColors: [...STUDIO_DEFAULTS.customColors], params: { ...STUDIO_DEFAULTS.params } },
    export: { ...EXPORT_DEFAULTS },
  };
}

export function withPaletteColors(p: Project): Project {
  return {
    ...p,
    paletteColors: {
      classic: PALETTES[p.classic.palette].inks,
      studio: resolvePalette(p.studio).inks,
    },
  };
}

export function serializeProject(p: Project): string {
  return JSON.stringify(withPaletteColors(p), null, 2);
}

export class ProjectError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(o: Record<string, unknown>, key: string, lo: number, hi: number, path: string, integer = false): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProjectError(`${path}.${key} fehlt oder ist keine Zahl.`);
  if (v < lo || v > hi) throw new ProjectError(`${path}.${key} = ${v} liegt außerhalb von ${lo} bis ${hi}.`);
  if (integer && !Number.isInteger(v)) throw new ProjectError(`${path}.${key} muss eine ganze Zahl sein.`);
  return v;
}

function bool(o: Record<string, unknown>, key: string, path: string): boolean {
  if (typeof o[key] !== 'boolean') throw new ProjectError(`${path}.${key} muss true oder false sein.`);
  return o[key] as boolean;
}

function oneOf<T extends string>(o: Record<string, unknown>, key: string, values: readonly T[], path: string): T {
  const v = o[key];
  if (typeof v !== 'string' || !values.includes(v as T)) throw new ProjectError(`${path}.${key} hat einen unbekannten Wert.`);
  return v as T;
}

function placement(v: unknown, path: string): Placement {
  if (!isObj(v)) throw new ProjectError(`${path} fehlt.`);
  return { offsetX: num(v, 'offsetX', -0.5, 0.5, path), scale: num(v, 'scale', 0.4, 1.6, path), mirror: bool(v, 'mirror', path) };
}

/** Prüft ein eingelesenes Projekt vollständig. Wirft ProjectError mit verständlicher Meldung. */
export function validateProject(raw: unknown): Project {
  if (!isObj(raw)) throw new ProjectError('Die Datei enthält kein Floralia-Projekt (kein JSON-Objekt).');
  if (raw.format !== PROJECT_FORMAT) throw new ProjectError('Die Datei ist kein Floralia-Projekt (Feld „format“ fehlt oder ist falsch).');
  if (raw.schema !== PROJECT_SCHEMA) throw new ProjectError(`Unbekannte Projektversion ${String(raw.schema)}. Diese Version von Floralia liest Schema ${PROJECT_SCHEMA}.`);
  if (typeof raw.generatorVersion !== 'string') throw new ProjectError('Generatorversion fehlt.');
  const major = raw.generatorVersion.split('.')[0];
  if (major !== GENERATOR_VERSION.split('.')[0]) {
    throw new ProjectError(`Das Projekt stammt von Generatorversion ${raw.generatorVersion}; unterstützt wird ${GENERATOR_VERSION.split('.')[0]}.x.`);
  }
  if (raw.prng !== STUDIO_PRNG_VERSION) throw new ProjectError(`Unbekannter Zufallsgenerator „${String(raw.prng)}“.`);
  const mode = oneOf(raw, 'mode', ['classic', 'studio'] as const, 'projekt');

  if (!isObj(raw.classic)) throw new ProjectError('Abschnitt „classic“ fehlt.');
  const c = raw.classic;
  const classic: ClassicSettings = {
    seed: num(c, 'seed', 0, 999999, 'classic', true),
    palette: num(c, 'palette', 0, PALETTES.length - 1, 'classic', true),
    density: num(c, 'density', ...CLASSIC_LIMITS.density, 'classic'),
    size: num(c, 'size', ...CLASSIC_LIMITS.size, 'classic'),
    alpha: num(c, 'alpha', ...CLASSIC_LIMITS.alpha, 'classic'),
    depth: num(c, 'depth', ...CLASSIC_LIMITS.depth, 'classic'),
    zoom: num(c, 'zoom', ...CLASSIC_LIMITS.zoom, 'classic'),
  };

  if (!isObj(raw.studio)) throw new ProjectError('Abschnitt „studio“ fehlt.');
  const s = raw.studio;
  const paletteIds = [...PALETTES.map((p) => p.id), 'custom'];
  const customColors = s.customColors;
  if (!Array.isArray(customColors) || customColors.length !== 4 || !customColors.every((x) => typeof x === 'string' && HEX_RE.test(x))) {
    throw new ProjectError('studio.customColors braucht vier Farben im Format #RRGGBB.');
  }
  if (!isObj(s.params)) throw new ProjectError('studio.params fehlt.');
  const params = {} as StudioSettings['params'];
  for (const spec of PARAM_SPECS) {
    params[spec.key] = num(s.params, spec.key, spec.min, spec.max, 'studio.params', spec.step >= 1);
  }
  const studio: StudioSettings = {
    seed: num(s, 'seed', 0, 999999, 'studio', true),
    paletteId: oneOf(s, 'paletteId', paletteIds, 'studio'),
    customColors: customColors as string[],
    variant: oneOf(s, 'variant', VARIANTS.map((v) => v.id), 'studio'),
    aspect: oneOf(s, 'aspect', ASPECTS.map((a) => a.id), 'studio'),
    compose: oneOf(s, 'compose', ['neu', 'beschnitt'] as const, 'studio'),
    focusX: num(s, 'focusX', 0, 1, 'studio'),
    focusY: num(s, 'focusY', 0, 1, 'studio'),
    showSilhouette: bool(s, 'showSilhouette', 'studio'),
    showSmoke: bool(s, 'showSmoke', 'studio'),
    params,
  };
  // Mehrere Pflanzen (optional, abwärtskompatibel)
  if (s.placement !== undefined) studio.placement = placement(s.placement, 'studio.placement');
  if (s.hidden !== undefined) studio.hidden = bool(s, 'hidden', 'studio');
  if (s.plantId !== undefined) studio.plantId = num(s, 'plantId', 1, 1e6, 'studio', true);
  if (s.plants !== undefined) {
    if (!Array.isArray(s.plants) || s.plants.length > MAX_PLANTS - 1) throw new ProjectError(`studio.plants muss eine Liste mit höchstens ${MAX_PLANTS - 1} Pflanzen sein.`);
    studio.plants = s.plants.map((raw, i) => {
      const path = `studio.plants[${i}]`;
      if (!isObj(raw) || !isObj(raw.params)) throw new ProjectError(`${path} ist ungültig.`);
      const pp = {} as StudioSettings['params'];
      for (const spec of PARAM_SPECS) pp[spec.key] = num(raw.params, spec.key, spec.min, spec.max, path + '.params', spec.step >= 1);
      return {
        id: num(raw, 'id', 1, 1e6, path, true),
        seed: num(raw, 'seed', 0, 999999, path, true),
        variant: oneOf(raw, 'variant', VARIANTS.map((v) => v.id), path),
        showSilhouette: bool(raw, 'showSilhouette', path),
        showSmoke: bool(raw, 'showSmoke', path),
        params: pp,
        placement: placement(raw.placement, path + '.placement'),
        hidden: bool(raw, 'hidden', path),
      };
    });
    const ids = [studio.plantId ?? 1, ...studio.plants.map((p) => p.id)];
    if (new Set(ids).size !== ids.length) throw new ProjectError('Pflanzen-IDs müssen eindeutig sein.');
  }

  const e = isObj(raw.export) ? raw.export : { ...EXPORT_DEFAULTS };
  const exp: ExportSettings = {
    widthMm: num(e, 'widthMm', MIN_FORMAT_MM, MAX_FORMAT_MM, 'export'),
    heightMm: num(e, 'heightMm', MIN_FORMAT_MM, MAX_FORMAT_MM, 'export'),
    bleedMm: num(e, 'bleedMm', 0, MAX_BLEED_MM, 'export'),
    fit: oneOf(e, 'fit', ['cover', 'contain'] as const, 'export'),
    transparent: bool(e, 'transparent', 'export'),
    thresholdMm: num(e, 'thresholdMm', 0, 2, 'export'),
    minStrokeFix: bool(e, 'minStrokeFix', 'export'),
    ppi: num(e, 'ppi', 36, 1200, 'export'),
    showTrim: bool(e, 'showTrim', 'export'),
    lockAspect: bool(e, 'lockAspect', 'export'),
  };

  return {
    format: PROJECT_FORMAT, schema: PROJECT_SCHEMA, generatorVersion: raw.generatorVersion, prng: STUDIO_PRNG_VERSION,
    mode, classic, studio, export: exp,
  };
}

export function parseProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError('Die Datei ist beschädigt: kein gültiges JSON.');
  }
  return validateProject(raw);
}

/* ---------------- Verlauf ---------------- */

export interface History {
  past: Project[];
  present: Project;
  future: Project[];
  /** Zustand zu Beginn eines laufenden Schiebereglerzugs */
  dragBase: Project | null;
}

export const HISTORY_LIMIT = 200;

export function initHistory(p: Project): History {
  return { past: [], present: p, future: [], dragBase: null };
}

export type HistoryAction =
  | { type: 'set'; project: Project }
  | { type: 'preview'; project: Project }
  | { type: 'commit' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'replace'; project: Project };

const same = (a: Project, b: Project) => JSON.stringify(a) === JSON.stringify(b);

export function historyReducer(h: History, a: HistoryAction): History {
  switch (a.type) {
    case 'set': {
      // Abgeschlossene Änderung: ein Verlaufseintrag
      const base = h.dragBase ?? h.present;
      if (same(base, a.project)) return { ...h, present: a.project, dragBase: null };
      return { past: [...h.past, base].slice(-HISTORY_LIMIT), present: a.project, future: [], dragBase: null };
    }
    case 'preview':
      // Laufender Zug: Vorschau ohne Verlaufseintrag
      return { ...h, present: a.project, dragBase: h.dragBase ?? h.present };
    case 'commit': {
      if (!h.dragBase) return h;
      if (same(h.dragBase, h.present)) return { ...h, dragBase: null };
      return { past: [...h.past, h.dragBase].slice(-HISTORY_LIMIT), present: h.present, future: [], dragBase: null };
    }
    case 'undo': {
      const base = h.dragBase ? historyReducer(h, { type: 'commit' }) : h;
      if (!base.past.length) return base;
      return { past: base.past.slice(0, -1), present: base.past[base.past.length - 1], future: [base.present, ...base.future], dragBase: null };
    }
    case 'redo': {
      if (!h.future.length) return h;
      return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), dragBase: null };
    }
    case 'replace':
      return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: a.project, future: [], dragBase: null };
  }
}

/* ---------------- Dateiname ---------------- */

export function exportFileName(p: Project, ext: 'svg' | 'png' | 'json', layoutMm?: { w: number; h: number; bleed: number }): string {
  const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/&/g, 'und').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const mode = p.mode === 'classic' ? 'klassik' : 'studio';
  const seed = p.mode === 'classic' ? p.classic.seed : p.studio.seed;
  const pal = p.mode === 'classic' ? PALETTES[p.classic.palette] : resolvePalette(p.studio);
  const palName = slug(pal.kind === 'wada' ? `wada-${pal.no}-${pal.name}` : pal.name);
  let name = `floralia_${mode}_seed-${seed}_${palName}`;
  if (layoutMm) {
    const f = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
    name += `_${f(layoutMm.w)}x${f(layoutMm.h)}mm_beschnitt-${f(layoutMm.bleed)}mm`;
  }
  return `${name}.${ext}`;
}
