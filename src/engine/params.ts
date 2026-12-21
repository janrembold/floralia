import type { Backdrop } from './backdrop';

/** Bildtypen, Einstellungen, Regler mit Bereichen, Startwerten und Sichtbarkeit je Bildtyp. */

export type Kind = 'mineral' | 'sonne' | 'begegnung';
export type Aspect = '4:3' | '3:4' | '1:1' | '3:2' | '2:3' | '16:9' | '9:16' | 'din-quer' | 'din-hoch';

export interface Pt {
  /** normalisiert auf die Bildbreite, 0–1 */
  x: number;
  /** normalisiert auf die Bildhöhe, 0–1 */
  y: number;
}

export interface Params {
  // Wachstum
  branchAmount: number;
  depth: number;
  spread: number;
  irregularity: number;
  trunkWidth: number;
  fineness: number;
  // Kreise
  bloomAmount: number;
  size: number;
  sizeSpread: number;
  circlesPerGroup: number;
  innerRings: number;
  packingGap: number;
  // Farbe und Linie
  outlineShare: number;
  strokeScale: number;
  opacity: number;
  accentShare: number;
  // Komposition
  pathWidth: number;
  edgeDensity: number;
  background: number;
  /** Deckkraft der optionalen Hintergrundfläche */
  backdropAmount: number;
  crop: number;
  // Bildtyp
  facetShare: number;
  opening: number;
  fieldRatio: number;
}

export type ParamKey = keyof Params;

/** Manueller Eingriff an einer Kreisgruppe, adressiert über ihre stabile ID. */
export interface GroupOverride {
  pinned?: boolean;
  /** 0,5–2 */
  scale?: number;
  hidden?: boolean;
}

export interface Settings {
  kind: Kind;
  seed: number;
  /** zweiter Seed (nur Begegnung: zweites Wachstumsfeld) */
  seedB: number;
  paletteId: string;
  /** Papier, Struktur, Haupt, Begleit, Akzent – nur bei paletteId === 'custom' */
  customColors: string[];
  aspect: Aspect;
  /** Zentrum des exportwirksamen Ausschnitts, 0–1 */
  focusX: number;
  focusY: number;
  /** Punkte der freien Bahn (2–5). null = automatisch aus dem Seed */
  path: Pt[] | null;
  /** Startpunkte des Wachstums (Mineralgarten: Adern, Begegnung: erstes Feld). null = automatisch */
  starts: Pt[] | null;
  /** Startpunkte des zweiten Felds (Begegnung). null = automatisch */
  startsB: Pt[] | null;
  /** leeres Zentrum (Sonnenstand). null = automatisch */
  center: Pt | null;
  /** Schwerpunkt. null = automatisch */
  emphasis: Pt | null;
  /** Facettenlinien in großen Inseln (Mineralgarten) */
  facets: boolean;
  /** blasse Hintergrundlinien */
  showBackground: boolean;
  /** optionale Hintergrundfläche hinter den Pflanzen */
  backdrop: Backdrop;
  params: Params;
  overrides: Record<string, GroupOverride>;
}

export type Group = 'wachstum' | 'kreise' | 'farbe' | 'komposition' | 'bildtyp';

export interface ParamSpec {
  key: ParamKey;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  help: string;
  group: Group;
  /** beeinflusst die Geometrie (sonst nur Farbe, Deckkraft, Strich) */
  geometric: boolean;
  /** Startwert je Bildtyp; fehlt ein Bildtyp, ist der Regler dort ausgeblendet */
  start: Partial<Record<Kind, number>>;
  /** abweichende Bezeichnung je Bildtyp */
  labels?: Partial<Record<Kind, string>>;
  helps?: Partial<Record<Kind, string>>;
}

const all = (m: number, s: number, b: number) => ({ mineral: m, sonne: s, begegnung: b });

export const PARAM_SPECS: ParamSpec[] = [
  { key: 'branchAmount', label: 'Astmenge', min: 0, max: 100, step: 1, unit: '%', group: 'wachstum', geometric: true, start: all(72, 55, 70),
    labels: { sonne: 'Verbindungslinien' },
    help: 'Aktiviert Äste in fester Reihenfolge, Eltern vor Kindern. Bei 0 bleiben nur die Grundformen (Hauptadern bzw. Stämme).',
    helps: { sonne: 'Anteil der kurzen Spiralzüge zwischen benachbarten Kreisgruppen. Bei 0 gibt es keine Verbindungslinien.' } },
  { key: 'depth', label: 'Verzweigungstiefe', min: 1, max: 8, step: 1, unit: 'Gen.', group: 'wachstum', geometric: true, start: { mineral: 5, begegnung: 6 },
    help: 'Höchste Astgeneration. 1 zeigt nur die Hauptadern bzw. Stämme.' },
  { key: 'spread', label: 'Spreizung', min: 10, max: 85, step: 1, unit: '°', group: 'wachstum', geometric: true, start: { mineral: 38, begegnung: 52 },
    help: 'Halber Sichtwinkel des Wachstums. Klein: lange, gestreckte Äste. Groß: frühe, weite Gabelungen.' },
  { key: 'irregularity', label: 'Unregelmäßigkeit', min: 0, max: 100, step: 1, unit: '%', group: 'wachstum', geometric: true, start: all(35, 40, 45),
    help: 'Korreliertes Rauschen in der Wuchsrichtung.',
    helps: { sonne: 'Stärke der niederfrequenten Wellen, die die Ringzone formen.' } },
  { key: 'trunkWidth', label: 'Stammstärke', min: 1, max: 16, step: 0.1, unit: 'E', group: 'wachstum', geometric: true, start: all(7, 3.2, 6),
    labels: { sonne: 'Linienstärke', mineral: 'Aderstärke' },
    help: 'Breite am Ansatz der stärksten Ader bzw. des Stamms in logischen Einheiten.',
    helps: { sonne: 'Strichbreite der Verbindungslinien (logische Einheiten × 0,1).' } },
  { key: 'fineness', label: 'Feinheit', min: 0, max: 100, step: 1, unit: '%', group: 'wachstum', geometric: true, start: all(65, 50, 70),
    help: 'Stärke der Verjüngung zu den Spitzen. Hoch: feine Endtriebe.',
    helps: { sonne: 'Verjüngung der Verbindungslinien zu ihren Enden.' } },

  { key: 'bloomAmount', label: 'Blütenmenge', min: 0, max: 100, step: 1, unit: '%', group: 'kreise', geometric: true, start: all(70, 62, 72),
    labels: { sonne: 'Kreisgruppen', mineral: 'Inselmenge' },
    help: 'Anteil aktiver Kreisgruppen an der aktiven Struktur. Bei 0 gibt es keine dekorativen Kreise.' },
  { key: 'size', label: 'Größe', min: 25, max: 200, step: 1, unit: '%', group: 'kreise', geometric: true, start: all(100, 100, 100),
    help: 'Skaliert jede Gruppe um ihren Mittelpunkt. Kreise, die in den Freiraum ragen würden, werden dort begrenzt und gezählt.' },
  { key: 'sizeSpread', label: 'Größenstreuung', min: 0, max: 100, step: 1, unit: '%', group: 'kreise', geometric: true, start: all(60, 65, 60),
    help: 'Von gleich großen Kreisen bis zu starken Unterschieden innerhalb einer Gruppe.' },
  { key: 'circlesPerGroup', label: 'Kreise pro Gruppe', min: 4, max: 60, step: 1, unit: '', group: 'kreise', geometric: true, start: all(18, 14, 12),
    help: 'Zielwert mit lokaler Variation.', helps: { sonne: 'Samen in den satten Farbkörpern.' } },
  { key: 'innerRings', label: 'Innenringe', min: 0, max: 4, step: 1, unit: '', group: 'kreise', geometric: true, start: all(2, 2, 1),
    help: 'Konzentrische oder leicht exzentrische Ringe in größeren Kreisen.' },
  { key: 'packingGap', label: 'Packungsabstand', min: 0, max: 30, step: 1, unit: '%', group: 'kreise', geometric: true, start: all(8, 10, 12),
    help: 'Mindestabstand zwischen gepackten Kreisen in Prozent des lokalen Radius.' },

  { key: 'outlineShare', label: 'Reine Konturen', min: 0, max: 100, step: 1, unit: '%', group: 'farbe', geometric: false, start: all(28, 35, 30),
    help: 'Anteil ungefüllter Kreise (leere Fassungen).' },
  { key: 'strokeScale', label: 'Strichstärke', min: 0, max: 250, step: 1, unit: '%', group: 'farbe', geometric: false, start: all(100, 100, 100),
    help: 'Breite aller Kreislinien und feinen Linien.' },
  { key: 'opacity', label: 'Deckkraft', min: 0, max: 100, step: 1, unit: '%', group: 'farbe', geometric: false, start: all(78, 82, 76),
    help: 'Deckkraft der Kreise. Überlagerungen bleiben einzeln transparent.' },
  { key: 'accentShare', label: 'Akzentanteil', min: 0, max: 30, step: 1, unit: '%', group: 'farbe', geometric: false, start: all(8, 7, 10),
    help: 'Anteil der Gruppen im Akzentton. Gewählt werden die Gruppen nahe Schwerpunkt bzw. Bahn.' },

  { key: 'pathWidth', label: 'Breite der freien Bahn', min: 2, max: 35, step: 0.5, unit: '%', group: 'komposition', geometric: true, start: all(7, 8, 4.5),
    help: 'Breite der unbedruckten Bahn in Prozent der kurzen Bildseite.' },
  { key: 'edgeDensity', label: 'Randverdichtung', min: 0, max: 100, step: 1, unit: '%', group: 'komposition', geometric: true, start: all(60, 55, 65),
    help: 'Verdichtung von Zielpunkten und Kreisen an den Rändern der Bahn, dazu der Saum aus kleinen Kreisen.' },
  { key: 'background', label: 'Hintergrundintensität', min: 0, max: 100, step: 1, unit: '%', group: 'komposition', geometric: false, start: all(45, 50, 40),
    help: 'Stärke der blassen Hintergrundlinien (Schichtlinien, Umlaufbahnen bzw. Feldlinien).' },
  { key: 'backdropAmount', label: 'Stärke der Fläche', min: 0, max: 100, step: 1, unit: '%', group: 'komposition', geometric: false, start: all(60, 60, 60),
    help: 'Stärke der gewählten Hintergrundfläche (Farbnebel, Lichtpunkte, Schattenzweige, Horizont). Wirkt nur, wenn eine Fläche gewählt ist.' },
  { key: 'crop', label: 'Exportwirksamer Ausschnitt', min: 100, max: 250, step: 1, unit: '%', group: 'komposition', geometric: true, start: all(100, 100, 100),
    help: 'Vergrößert das Motiv um das Ausschnittzentrum – wirkt auf Vorschau und Export. Der Ansichtszoom unter der Vorschau ist davon getrennt.' },

  { key: 'facetShare', label: 'Facettenanteil', min: 0, max: 100, step: 1, unit: '%', group: 'bildtyp', geometric: true, start: { mineral: 50 },
    help: 'Wie viele der größten Inseln (höchstens vier) facettiert werden.' },
  { key: 'opening', label: 'Sichelöffnung', min: 10, max: 140, step: 1, unit: '°', group: 'bildtyp', geometric: true, start: { sonne: 62 },
    help: 'Winkelbreite der Öffnung in der Ringzone.' },
  { key: 'fieldRatio', label: 'Verhältnis der Felder', min: 20, max: 80, step: 1, unit: '%', group: 'bildtyp', geometric: true, start: { begegnung: 50 },
    help: 'Anteil des ersten (feinen) Felds an der Bildhöhe. Verschiebt die Bahn als Ganzes.' },
];

export const PARAM_BY_KEY = Object.fromEntries(PARAM_SPECS.map((s) => [s.key, s])) as Record<ParamKey, ParamSpec>;

/** Neutrale Werte für Regler, die in einem Bildtyp ausgeblendet sind (werden nicht ausgewertet). */
const HIDDEN_DEFAULT: Partial<Params> = { depth: 5, spread: 40, facetShare: 50, opening: 60, fieldRatio: 50 };

export function visibleParams(kind: Kind): ParamSpec[] {
  return PARAM_SPECS.filter((s) => s.start[kind] !== undefined);
}

export function paramLabel(spec: ParamSpec, kind: Kind): string {
  return spec.labels?.[kind] ?? spec.label;
}
export function paramHelp(spec: ParamSpec, kind: Kind): string {
  return spec.helps?.[kind] ?? spec.help;
}

export function defaultParams(kind: Kind): Params {
  const p = {} as Params;
  for (const s of PARAM_SPECS) p[s.key] = s.start[kind] ?? (HIDDEN_DEFAULT[s.key] as number);
  return p;
}

export const KINDS: { id: Kind; label: string; short: string; help: string; palette: string; aspect: Aspect; seed: number }[] = [
  { id: 'mineral', label: 'Mineralgarten', short: 'gerichtetes Wachstum', palette: 'turmalin', aspect: '4:3', seed: 817,
    help: 'Ein gebogenes Feld wächst von der Seite diagonal ins Blatt. Adern, Inseln aus gepackten Kreisen, facettierte Minerale.' },
  { id: 'sonne', label: 'Sonnenstand', short: 'phyllotaktische Ordnung', palette: 'mondstein', aspect: '4:3', seed: 41,
    help: 'Kreisgruppen im goldenen Winkel um ein verschobenes, leeres Zentrum, als offene Sichel. Kein Stamm.' },
  { id: 'begegnung', label: 'Begegnung', short: 'zwei Wachstumsfelder', palette: 'saphir-kupfer', aspect: '3:4', seed: 6021,
    help: 'Zwei verschiedene Pflanzen wachsen von gegenüberliegenden Kanten aufeinander zu. Ein schmaler Zwischenraum trennt sie.' },
];

export function defaultSettings(kind: Kind, seed?: number): Settings {
  const k = KINDS.find((x) => x.id === kind)!;
  return {
    kind,
    seed: seed ?? k.seed,
    seedB: kind === 'begegnung' ? 2909 : 0,
    paletteId: k.palette,
    customColors: ['#f4efe6', '#2a2630', '#3e6f8e', '#c98a5a', '#b5344c'],
    aspect: k.aspect,
    focusX: 0.5,
    focusY: 0.5,
    path: null,
    starts: null,
    startsB: null,
    center: null,
    emphasis: null,
    facets: true,
    showBackground: true,
    backdrop: 'ohne',
    params: defaultParams(kind),
    overrides: {},
  };
}

export const ASPECTS: { id: Aspect; label: string; ratio: number }[] = [
  { id: '4:3', label: '4:3 quer', ratio: 4 / 3 },
  { id: '3:4', label: '3:4 hoch', ratio: 3 / 4 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:2', label: '3:2 quer', ratio: 3 / 2 },
  { id: '2:3', label: '2:3 hoch', ratio: 2 / 3 },
  { id: '16:9', label: '16:9 quer', ratio: 16 / 9 },
  { id: '9:16', label: '9:16 hoch', ratio: 9 / 16 },
  { id: 'din-quer', label: 'DIN quer (√2:1)', ratio: Math.SQRT2 },
  { id: 'din-hoch', label: 'DIN hoch (1:√2)', ratio: 1 / Math.SQRT2 },
];

/**
 * Logische Fläche: 4:3 = 1200 × 900 Einheiten. Andere Seitenverhältnisse
 * behalten die Fläche von 1 080 000 E² bei einheitlicher Skalierung.
 */
export function viewportFor(aspect: Aspect): { width: number; height: number } {
  if (aspect === '4:3') return { width: 1200, height: 900 };
  if (aspect === '3:4') return { width: 900, height: 1200 };
  const ratio = ASPECTS.find((a) => a.id === aspect)!.ratio;
  const h = Math.sqrt(1080000 / ratio);
  return { width: Math.round(h * ratio), height: Math.round(h) };
}

export const MAX_PATH_POINTS = 5;
export const MIN_PATH_POINTS = 2;
