import { BACKDROP_IDS } from '../engine/backdrop';
import { HEX_RE } from '../engine/color';
import { GENERATOR_VERSION } from '../engine/generate';
import { CUSTOM_DEFAULT, PALETTES, paletteLabel, resolvePalette } from '../engine/palettes';
import {
  ASPECTS, defaultSettings, KINDS, MAX_PATH_POINTS, MIN_PATH_POINTS, PARAM_BY_KEY, PARAM_SPECS, type Aspect, type GroupOverride, type Kind, type Pt, type Settings,
} from '../engine/params';
import { ALGORITHM_VERSION, PRNG_VERSION } from '../engine/random';
import { MAX_BLEED_MM, MAX_FORMAT_MM, MIN_FORMAT_MM, type Fit } from '../render/printGeometry';

/** Validierbares JSON-Projekt, Schema 2 (Generator 2.x). */

export const PROJECT_FORMAT = 'floralia-projekt';
export const PROJECT_SCHEMA = 2;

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

export interface NamedVariant {
  id: string;
  name: string;
  settings: Settings;
}

/** Eintrag der interaktiven Auswahl: welche Eltern, welcher Seed, was übernommen wurde. */
export interface LineageEntry {
  id: string;
  /** IDs der zwei gewählten Favoriten */
  parents: [string, string];
  seed: number;
  /** Parametergruppe → übernommen von Elternteil A oder B */
  adopted: Record<string, 'A' | 'B'>;
  mutated: { key: string; from: number; to: number }[];
  /** konstant gehalten */
  kept: string[];
}

export type ReviewState = 'offen' | 'ueberarbeiten' | 'geprueft';
export interface ReviewItem {
  state: ReviewState;
  comment: string;
}

export interface MigrationInfo {
  fromSchema: number;
  fromGenerator: string;
  adopted: string[];
  dropped: string[];
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  schema: number;
  generatorVersion: string;
  algorithm: string;
  prng: string;
  settings: Settings;
  export: ExportSettings;
  variants: NamedVariant[];
  lineage: LineageEntry[];
  /** gestalterische Entscheidungen (nur im Werkprotokoll, nie im SVG) */
  notes: string;
  review: ReviewItem[];
  migratedFrom?: MigrationInfo;
}

export const REVIEW_QUESTIONS = [
  'Welche Entscheidungen zu Form, Raum, Rhythmus und Detail habe ich selbst getroffen? Welche sind in der Projektdatei nachvollziehbar?',
  'Werden in meinem Entwurf auffällige individuelle Beziehungen einer konkreten fremden Vorlage wiedererkennbar, etwa dieselbe Gabelung samt charakteristisch angeordneten Gruppen und Leerstellen?',
  'Bleibt diese Nähe bestehen, wenn ich Farbe, Orientierung oder Ausschnitt gedanklich ausblende? Falls ja: die zugrunde liegende Komposition überarbeiten.',
  'Sind fremde Assets, Code, Palettendaten und Schriften identifiziert und ist die beabsichtigte Nutzung durch deren Bedingungen gedeckt? Ungeklärte Punkte markieren.',
  'Sind Werktitel, Produkttext, Künstlerangabe und Aufmachung eigenständig und frei von irreführenden Hinweisen auf eine Zusammenarbeit oder Herkunft?',
];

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

export function exportDefaultsFor(aspect: Aspect): ExportSettings {
  const ratio = ASPECTS.find((a) => a.id === aspect)!.ratio;
  if (ratio >= 1) return { ...EXPORT_DEFAULTS, widthMm: 600, heightMm: Math.round((600 / ratio) * 10) / 10 };
  return { ...EXPORT_DEFAULTS, widthMm: Math.round(600 * ratio * 10) / 10, heightMm: 600 };
}

export function defaultProject(kind: Kind = 'mineral'): Project {
  const settings = defaultSettings(kind);
  return {
    format: PROJECT_FORMAT,
    schema: PROJECT_SCHEMA,
    generatorVersion: GENERATOR_VERSION,
    algorithm: ALGORITHM_VERSION,
    prng: PRNG_VERSION,
    settings,
    export: exportDefaultsFor(settings.aspect),
    variants: [],
    lineage: [],
    notes: '',
    review: REVIEW_QUESTIONS.map(() => ({ state: 'offen', comment: '' })),
  };
}

/** Vollständiges Projekt-JSON (lokal: Datei, Speicher). */
export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 2);
}

/** Nur die erzeugungsrelevanten Angaben – für die Metadaten im SVG. Ohne Notizen, Prüfliste, Varianten und Verlauf. */
export function generationRecord(p: Project): string {
  const pal = resolvePalette(p.settings.paletteId, p.settings.customColors);
  return JSON.stringify({
    format: PROJECT_FORMAT, schema: p.schema, generatorVersion: p.generatorVersion, algorithm: p.algorithm, prng: p.prng,
    settings: p.settings, export: p.export, palette: { name: paletteLabel(pal), colors: pal.inks },
  });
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
function str(o: Record<string, unknown>, key: string, path: string, max = 20000): string {
  const v = o[key];
  if (typeof v !== 'string' || v.length > max) throw new ProjectError(`${path}.${key} muss ein Text sein.`);
  return v;
}
function pt(v: unknown, path: string): Pt {
  if (!isObj(v)) throw new ProjectError(`${path} ist kein Punkt.`);
  return { x: num(v, 'x', -0.5, 1.5, path), y: num(v, 'y', -0.5, 1.5, path) };
}
function pts(v: unknown, path: string, min: number, max: number): Pt[] | null {
  if (v === null) return null;
  if (!Array.isArray(v) || v.length < min || v.length > max) throw new ProjectError(`${path} braucht ${min} bis ${max} Punkte oder null.`);
  return v.map((q, i) => pt(q, `${path}[${i}]`));
}

export function validateSettings(raw: unknown, path = 'settings'): Settings {
  if (!isObj(raw)) throw new ProjectError(`Abschnitt „${path}“ fehlt.`);
  const kind = oneOf(raw, 'kind', KINDS.map((k) => k.id), path);
  const paletteIds = [...PALETTES.map((p) => p.id), 'custom'];
  const cc = raw.customColors;
  if (!Array.isArray(cc) || cc.length !== 5 || !cc.every((x) => typeof x === 'string' && HEX_RE.test(x))) {
    throw new ProjectError(`${path}.customColors braucht fünf Farben im Format #RRGGBB.`);
  }
  if (!isObj(raw.params)) throw new ProjectError(`${path}.params fehlt.`);
  // Projekte vor Einführung der Hintergrundfläche: Regler fehlt → Startwert
  const rawParams: Record<string, unknown> = raw.params.backdropAmount === undefined
    ? { ...raw.params, backdropAmount: PARAM_BY_KEY.backdropAmount.start[kind as Kind] ?? 60 } : raw.params;
  const params = {} as Settings['params'];
  for (const spec of PARAM_SPECS) params[spec.key] = num(rawParams, spec.key, spec.min, spec.max, `${path}.params`, spec.step >= 1);
  const ov = raw.overrides;
  if (!isObj(ov)) throw new ProjectError(`${path}.overrides fehlt.`);
  const overrides: Record<string, GroupOverride> = {};
  for (const [id, v] of Object.entries(ov)) {
    if (!/^[A-Za-z][\w-]{0,80}$/.test(id) || !isObj(v)) throw new ProjectError(`${path}.overrides enthält eine ungültige Gruppe.`);
    const o: GroupOverride = {};
    if (v.pinned !== undefined) o.pinned = bool(v, 'pinned', `${path}.overrides.${id}`);
    if (v.hidden !== undefined) o.hidden = bool(v, 'hidden', `${path}.overrides.${id}`);
    if (v.scale !== undefined) o.scale = num(v, 'scale', 0.5, 2, `${path}.overrides.${id}`);
    overrides[id] = o;
  }
  return {
    kind,
    seed: num(raw, 'seed', 0, 999999, path, true),
    seedB: num(raw, 'seedB', 0, 999999, path, true),
    paletteId: oneOf(raw, 'paletteId', paletteIds, path),
    customColors: cc as string[],
    aspect: oneOf(raw, 'aspect', ASPECTS.map((a) => a.id), path),
    focusX: num(raw, 'focusX', 0, 1, path),
    focusY: num(raw, 'focusY', 0, 1, path),
    path: pts(raw.path, `${path}.path`, MIN_PATH_POINTS, MAX_PATH_POINTS),
    starts: pts(raw.starts, `${path}.starts`, 1, 5),
    startsB: pts(raw.startsB, `${path}.startsB`, 1, 4),
    center: raw.center === null ? null : pt(raw.center, `${path}.center`),
    emphasis: raw.emphasis === null ? null : pt(raw.emphasis, `${path}.emphasis`),
    facets: bool(raw, 'facets', path),
    showBackground: bool(raw, 'showBackground', path),
    backdrop: raw.backdrop === undefined ? 'ohne' : oneOf(raw, 'backdrop', BACKDROP_IDS, path),
    params,
    overrides,
  };
}

function validateExport(e: Record<string, unknown>): ExportSettings {
  return {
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
}

/** Prüft ein Projekt nach Schema 2 vollständig. Wirft ProjectError mit verständlicher Meldung. */
export function validateProject(raw: unknown): Project {
  if (!isObj(raw)) throw new ProjectError('Die Datei enthält kein Floralia-Projekt (kein JSON-Objekt).');
  if (raw.format !== PROJECT_FORMAT) throw new ProjectError('Die Datei ist kein Floralia-Projekt (Feld „format“ fehlt oder ist falsch).');
  if (raw.schema !== PROJECT_SCHEMA) throw new ProjectError(`Unbekannte Projektversion ${String(raw.schema)}. Diese Version liest Schema ${PROJECT_SCHEMA} und übernimmt Schema 1 als Kopie.`);
  if (typeof raw.generatorVersion !== 'string' || raw.generatorVersion.split('.')[0] !== GENERATOR_VERSION.split('.')[0]) {
    throw new ProjectError(`Das Projekt stammt von Generatorversion ${String(raw.generatorVersion)}; unterstützt wird ${GENERATOR_VERSION.split('.')[0]}.x.`);
  }
  if (raw.prng !== PRNG_VERSION) throw new ProjectError(`Unbekannter Zufallsgenerator „${String(raw.prng)}“.`);
  if (raw.algorithm !== ALGORITHM_VERSION) {
    throw new ProjectError(`Das Projekt wurde mit Geometrie „${String(raw.algorithm)}“ berechnet; diese Version rechnet mit „${ALGORITHM_VERSION}“ und würde ein anderes Bild erzeugen.`);
  }
  const settings = validateSettings(raw.settings);
  const exp = validateExport(isObj(raw.export) ? raw.export : { ...EXPORT_DEFAULTS });
  const variants: NamedVariant[] = [];
  if (raw.variants !== undefined) {
    if (!Array.isArray(raw.variants) || raw.variants.length > 50) throw new ProjectError('variants muss eine Liste mit höchstens 50 Einträgen sein.');
    raw.variants.forEach((v, i) => {
      if (!isObj(v)) throw new ProjectError(`variants[${i}] ist ungültig.`);
      variants.push({ id: str(v, 'id', `variants[${i}]`, 40), name: str(v, 'name', `variants[${i}]`, 120), settings: validateSettings(v.settings, `variants[${i}].settings`) });
    });
  }
  const lineage: LineageEntry[] = [];
  if (raw.lineage !== undefined) {
    if (!Array.isArray(raw.lineage) || raw.lineage.length > 500) throw new ProjectError('lineage muss eine Liste sein.');
    raw.lineage.forEach((l, i) => {
      const P = `lineage[${i}]`;
      if (!isObj(l) || !Array.isArray(l.parents) || l.parents.length !== 2 || !isObj(l.adopted) || !Array.isArray(l.mutated) || !Array.isArray(l.kept)) throw new ProjectError(`${P} ist ungültig.`);
      lineage.push({
        id: str(l, 'id', P, 40),
        parents: [String(l.parents[0]).slice(0, 40), String(l.parents[1]).slice(0, 40)],
        seed: num(l, 'seed', 0, 999999, P, true),
        adopted: Object.fromEntries(Object.entries(l.adopted).map(([k, v]) => [k.slice(0, 40), v === 'B' ? 'B' : 'A'])),
        mutated: l.mutated.filter(isObj).map((m) => ({ key: String(m.key).slice(0, 40), from: Number(m.from), to: Number(m.to) })).filter((m) => Number.isFinite(m.from) && Number.isFinite(m.to)),
        kept: l.kept.map((k) => String(k).slice(0, 40)),
      });
    });
  }
  const review = REVIEW_QUESTIONS.map((_, i) => {
    const r = Array.isArray(raw.review) ? raw.review[i] : undefined;
    if (!isObj(r)) return { state: 'offen' as ReviewState, comment: '' };
    return { state: oneOf(r, 'state', ['offen', 'ueberarbeiten', 'geprueft'] as const, `review[${i}]`), comment: str(r, 'comment', `review[${i}]`, 4000) };
  });
  const notes = raw.notes === undefined ? '' : str(raw, 'notes', 'projekt');
  const p: Project = {
    format: PROJECT_FORMAT, schema: PROJECT_SCHEMA, generatorVersion: raw.generatorVersion, algorithm: ALGORITHM_VERSION, prng: PRNG_VERSION,
    settings, export: exp, variants, lineage, notes, review,
  };
  if (isObj(raw.migratedFrom)) {
    const m = raw.migratedFrom;
    p.migratedFrom = {
      fromSchema: num(m, 'fromSchema', 0, 99, 'migratedFrom', true), fromGenerator: str(m, 'fromGenerator', 'migratedFrom', 40),
      adopted: Array.isArray(m.adopted) ? m.adopted.map(String) : [], dropped: Array.isArray(m.dropped) ? m.dropped.map(String) : [],
    };
  }
  return p;
}

/* ---------------- Altprojekte (Schema 1, Generator 1.x) ---------------- */

/**
 * Übernimmt kompatible Werte eines Projekts aus Generator 1.x als neues
 * Projekt (Mineralgarten). Die Quelldatei bleibt unverändert. Das Ergebnis
 * wird vollständig neu berechnet und sieht anders aus als das alte Bild.
 */
export function migrateV1(raw: Record<string, unknown>): { project: Project; info: MigrationInfo } {
  const p = defaultProject('mineral');
  const s = p.settings;
  const adopted: string[] = [];
  const dropped: string[] = [];
  const st = isObj(raw.studio) ? raw.studio : null;
  const fromClassic = raw.mode === 'classic';
  if (fromClassic) dropped.push('Klassik-Modus (exakte Reproduktion der alten Komposition ist entfallen)');
  if (st) {
    const take = (cond: boolean, label: string, fn: () => void) => {
      if (!cond) return;
      try {
        fn();
        adopted.push(label);
      } catch {
        dropped.push(label + ' (ungültig)');
      }
    };
    take(typeof st.seed === 'number' && Number.isInteger(st.seed) && st.seed >= 0 && st.seed <= 999999, `Seed ${String(st.seed)}`, () => { s.seed = st.seed as number; });
    take(typeof st.paletteId === 'string' && PALETTES.some((x) => x.id === st.paletteId), `Farbwelt „${String(st.paletteId)}“`, () => { s.paletteId = st.paletteId as string; });
    if (st.paletteId === 'custom' && Array.isArray(st.customColors) && st.customColors.length === 4 && st.customColors.every((c) => typeof c === 'string' && HEX_RE.test(c))) {
      const [main, companion, accent, structure] = st.customColors as string[];
      s.paletteId = 'custom';
      s.customColors = [CUSTOM_DEFAULT[0], structure, main, companion, accent];
      adopted.push('eigene Palette (vier Farben; Papierfarbe neu gesetzt)');
    }
    take(typeof st.aspect === 'string' && ASPECTS.some((a) => a.id === st.aspect), `Seitenverhältnis ${String(st.aspect)}`, () => { s.aspect = st.aspect as Aspect; });
    take(typeof st.focusX === 'number' && typeof st.focusY === 'number', 'Ausschnittzentrum', () => {
      s.focusX = Math.min(1, Math.max(0, st.focusX as number));
      s.focusY = Math.min(1, Math.max(0, st.focusY as number));
    });
    const pr = isObj(st.params) ? st.params : {};
    const map: [string, keyof Settings['params'], (v: number) => number, string][] = [
      ['branchAmount', 'branchAmount', (v) => v, 'Astmenge'],
      ['depth', 'depth', (v) => Math.round(v), 'Verzweigungstiefe'],
      ['spread', 'spread', (v) => v, 'Spreizung'],
      ['irregularity', 'irregularity', (v) => v, 'Unregelmäßigkeit'],
      ['trunkWidth', 'trunkWidth', (v) => v, 'Stammstärke'],
      ['fineness', 'fineness', (v) => v, 'Feinheit'],
      ['bloomAmount', 'bloomAmount', (v) => v, 'Blütenmenge'],
      ['bloomSize', 'size', (v) => v, 'Blütengröße → Größe'],
      ['sizeSpread', 'sizeSpread', (v) => v, 'Größenstreuung'],
      ['circlesPerBloom', 'circlesPerGroup', (v) => Math.round(v), 'Kreise je Hauptblüte → Kreise pro Gruppe'],
      ['nesting', 'innerRings', (v) => Math.round(v), 'Verschachtelung → Innenringe'],
      ['outlineShare', 'outlineShare', (v) => v, 'Reine Konturen'],
      ['strokeScale', 'strokeScale', (v) => v, 'Konturstärke → Strichstärke'],
      ['opacity', 'opacity', (v) => v, 'Deckkraft'],
      ['background', 'background', (v) => v, 'Hintergrund → Hintergrundintensität'],
      ['crop', 'crop', (v) => v, 'Bildausschnitt'],
    ];
    for (const [from, to, f, label] of map) {
      const v = pr[from];
      const spec = PARAM_SPECS.find((x) => x.key === to)!;
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const nv = Math.min(spec.max, Math.max(spec.min, f(v)));
      s.params[to] = nv;
      adopted.push(nv === f(v) ? label : `${label} (auf ${nv} begrenzt)`);
    }
    for (const k of ['smoke', 'freeSpace']) if (k in pr) dropped.push(k === 'smoke' ? 'Rauchgraue Ebene' : 'Freifläche (ersetzt durch die freie Bahn)');
    if ('variant' in st) dropped.push(`Variante „${String(st.variant)}“ (alte Kompositionen entfallen)`);
    if ('showSilhouette' in st || 'showSmoke' in st) dropped.push('Silhouetten- und Rauchebenen (entfallen)');
    if (Array.isArray(st.plants) && st.plants.length) dropped.push(`${st.plants.length} weitere Pflanze(n) der Leinwand`);
    if ('compose' in st) dropped.push('Formatmodus „neu komponiert / beschnitten“');
  } else dropped.push('Studio-Einstellungen fehlen');
  if (isObj(raw.export)) {
    try {
      p.export = validateExport(raw.export);
      adopted.push('Exporteinstellungen (Endformat, Beschnitt, Vorprüfung)');
    } catch {
      dropped.push('Exporteinstellungen (ungültig)');
    }
  }
  const info: MigrationInfo = { fromSchema: Number(raw.schema) || 1, fromGenerator: String(raw.generatorVersion ?? 'unbekannt').slice(0, 40), adopted, dropped };
  p.migratedFrom = info;
  return { project: p, info };
}

export interface ParsedProject {
  project: Project;
  /** gesetzt, wenn ein Altprojekt als Kopie übernommen wurde – vor dem Speichern erklären */
  migration?: MigrationInfo;
}

export function parseProjectText(text: string): ParsedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectError('Die Datei ist beschädigt: kein gültiges JSON.');
  }
  if (isObj(raw) && raw.format === PROJECT_FORMAT && raw.schema === 1) {
    const { project, info } = migrateV1(raw);
    return { project, migration: info };
  }
  return { project: validateProject(raw) };
}

/** Nur Schema 2 (für den lokalen Speicher). */
export function parseProject(text: string): Project {
  const r = parseProjectText(text);
  if (r.migration) throw new ProjectError('Altprojekt – bitte über „Projekt laden“ als Kopie übernehmen.');
  return r.project;
}

/* ---------------- Verlauf ---------------- */

export interface History {
  past: Project[];
  present: Project;
  future: Project[];
  /** Zustand zu Beginn eines laufenden Zugs */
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
      const base = h.dragBase ?? h.present;
      if (same(base, a.project)) return { ...h, present: a.project, dragBase: null };
      return { past: [...h.past, base].slice(-HISTORY_LIMIT), present: a.project, future: [], dragBase: null };
    }
    case 'preview':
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

/* ---------------- Dateinamen ---------------- */

const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/&/g, 'und').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Sprechender Dateiname: Bildtyp, Seed(s), Palette, Endmaß, Beschnitt. Keine Namen, keine Datumsangaben. */
export function exportFileName(p: Project, ext: 'svg' | 'png' | 'json' | 'md', layoutMm?: { w: number; h: number; bleed: number }, suffix = ''): string {
  const s = p.settings;
  const kind = KINDS.find((k) => k.id === s.kind)!;
  const pal = resolvePalette(s.paletteId, s.customColors);
  const palName = slug(pal.kind === 'wada' ? `wada-${pal.no}-${pal.name}` : pal.name);
  const seed = s.kind === 'begegnung' ? `${s.seed}-${s.seedB}` : String(s.seed);
  let name = `floralia_${slug(kind.label)}_seed-${seed}_${palName}`;
  if (layoutMm) {
    const f = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
    name += `_${f(layoutMm.w)}x${f(layoutMm.h)}mm_beschnitt-${f(layoutMm.bleed)}mm`;
  }
  return `${name}${suffix}.${ext}`;
}
