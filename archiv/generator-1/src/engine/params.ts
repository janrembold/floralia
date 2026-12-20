/** Studio-Parameter mit Bereichen, Startwerten, Einheiten und Hilfetexten. */

export type Variant = 'weite-krone' | 'seitlicher-zweig' | 'haengender-garten';
export type Aspect = '4:3' | '3:4' | '1:1' | '3:2' | '2:3' | '16:9' | 'din-quer' | 'din-hoch';
export type Compose = 'neu' | 'beschnitt';

export interface StudioParams {
  branchAmount: number;
  depth: number;
  spread: number;
  irregularity: number;
  trunkWidth: number;
  fineness: number;
  bloomAmount: number;
  bloomSize: number;
  sizeSpread: number;
  nesting: number;
  circlesPerBloom: number;
  outlineShare: number;
  strokeScale: number;
  opacity: number;
  background: number;
  smoke: number;
  freeSpace: number;
  crop: number;
}

/** Platzierung einer Pflanze auf der Leinwand: um die Mitte der Unterkante. */
export interface Placement {
  /** waagerechter Versatz als Anteil der Bildbreite, -0,5 … 0,5 */
  offsetX: number;
  /** Größe, 0,4 … 1,6 */
  scale: number;
  mirror: boolean;
}

export const IDENTITY_PLACEMENT: Placement = { offsetX: 0, scale: 1, mirror: false };

/** Pflanzenspezifische Einstellungen (alles außer Leinwand: Palette, Format, Ausschnitt). */
export interface PlantSettings {
  /** stabile Pflanzen-ID; Pflanze 1 hat ID 1 */
  id: number;
  seed: number;
  variant: Variant;
  showSilhouette: boolean;
  showSmoke: boolean;
  /** params.crop wird ignoriert – der Ausschnitt gehört zur Leinwand */
  params: StudioParams;
  placement: Placement;
  hidden: boolean;
}

export const MAX_PLANTS = 6;

export interface StudioSettings {
  /** Weitere Pflanzen; sie werden nach Pflanze 1 gezeichnet, die letzte liegt vorne. */
  plants?: PlantSettings[];
  /** Pflanze 1: ID, Platzierung und Sichtbarkeit (optional, Standard: ID 1, unverändert, sichtbar) */
  plantId?: number;
  placement?: Placement;
  hidden?: boolean;
  seed: number;
  paletteId: string;
  /** Nur bei paletteId === 'custom' */
  customColors: string[];
  variant: Variant;
  aspect: Aspect;
  compose: Compose;
  /** Zentrum des Bildausschnitts, normalisiert 0–1 */
  focusX: number;
  focusY: number;
  showSilhouette: boolean;
  showSmoke: boolean;
  params: StudioParams;
}

export interface ParamSpec {
  key: keyof StudioParams;
  label: string;
  min: number;
  max: number;
  step: number;
  start: number;
  unit: string;
  help: string;
  group: 'haupt' | 'aeste' | 'blueten' | 'tiefe' | 'ausschnitt';
}

export const PARAM_SPECS: ParamSpec[] = [
  { key: 'branchAmount', label: 'Astmenge', min: 0, max: 100, step: 1, start: 64, unit: '%', group: 'haupt', help: 'Aktiviert zusätzliche Astpfade. Bei 0 bleibt nur der Stamm.' },
  { key: 'bloomAmount', label: 'Blütenmenge', min: 0, max: 100, step: 1, start: 79, unit: '%', group: 'haupt', help: 'Anteil aktiver Hauptblüten. Bei 0 gibt es keine Vordergrundblüten.' },
  { key: 'depth', label: 'Verzweigungstiefe', min: 1, max: 8, step: 1, start: 5, unit: 'Gen.', group: 'aeste', help: 'Maximale Anzahl Kindgenerationen.' },
  { key: 'spread', label: 'Spreizung', min: 10, max: 85, step: 1, start: 48, unit: '°', group: 'aeste', help: 'Typischer Abzweigwinkel.' },
  { key: 'irregularity', label: 'Unregelmäßigkeit', min: 0, max: 100, step: 1, start: 38, unit: '%', group: 'aeste', help: 'Korrelierte Richtungsabweichung, sichtbare Knicke.' },
  { key: 'trunkWidth', label: 'Stammstärke', min: 1, max: 16, step: 0.1, start: 5.6, unit: 'E', group: 'aeste', help: 'Breite am Stammfuß in logischen Einheiten.' },
  { key: 'fineness', label: 'Feinheit der Zweige', min: 0, max: 100, step: 1, start: 72, unit: '%', group: 'aeste', help: 'Verjüngung und feine Endsegmente.' },
  { key: 'bloomSize', label: 'Blütengröße', min: 25, max: 200, step: 1, start: 100, unit: '%', group: 'blueten', help: 'Skaliert jede Blüte um ihren festen Anker.' },
  { key: 'sizeSpread', label: 'Größenstreuung', min: 0, max: 100, step: 1, start: 78, unit: '%', group: 'blueten', help: 'Von gleich großen bis zu winzigen und sehr großen Gruppen.' },
  { key: 'nesting', label: 'Verschachtelung', min: 0, max: 4, step: 1, start: 2, unit: 'Eb.', group: 'blueten', help: 'Zusätzliche Blütenebenen innerhalb einer Blüte.' },
  { key: 'circlesPerBloom', label: 'Kreise je Hauptblüte', min: 4, max: 40, step: 1, start: 16, unit: '', group: 'blueten', help: 'Zielwert mit lokaler Variation.' },
  { key: 'outlineShare', label: 'Reine Konturen', min: 0, max: 100, step: 1, start: 23, unit: '%', group: 'blueten', help: 'Anteil ungefüllter Vordergrundkreise.' },
  { key: 'strokeScale', label: 'Konturstärke', min: 0, max: 250, step: 1, start: 100, unit: '%', group: 'blueten', help: 'Breite der Kreislinien.' },
  { key: 'opacity', label: 'Deckkraft', min: 0, max: 100, step: 1, start: 66, unit: '%', group: 'blueten', help: 'Vordergrundblüten samt Ringen.' },
  { key: 'background', label: 'Hintergrund', min: 0, max: 100, step: 1, start: 63, unit: '%', group: 'tiefe', help: 'Gesamte Vegetation hinter dem Hauptbaum.' },
  { key: 'smoke', label: 'Rauchgraue Ebene', min: 0, max: 100, step: 1, start: 60, unit: '%', group: 'tiefe', help: 'Zusätzliche relative Stärke der monochromen Gruppen.' },
  { key: 'freeSpace', label: 'Freifläche', min: 0, max: 100, step: 1, start: 42, unit: '%', group: 'tiefe', help: 'Stärke der räumlichen Ausschlusszonen.' },
  { key: 'crop', label: 'Bildausschnitt', min: 100, max: 250, step: 1, start: 100, unit: '%', group: 'ausschnitt', help: 'Exportwirksamer Zoom um das verschiebbare Zentrum.' },
];

export const STUDIO_PARAM_DEFAULTS: StudioParams = Object.fromEntries(PARAM_SPECS.map((p) => [p.key, p.start])) as unknown as StudioParams;

export const STUDIO_DEFAULTS: StudioSettings = {
  seed: 1408,
  paletteId: 'kamelie',
  customColors: ['#c0392b', '#e8a87c', '#41729f', '#1d1a22'],
  variant: 'weite-krone',
  aspect: '4:3',
  compose: 'neu',
  focusX: 0.5,
  focusY: 0.45,
  showSilhouette: true,
  showSmoke: true,
  params: { ...STUDIO_PARAM_DEFAULTS },
};

export const VARIANTS: { id: Variant; label: string; help: string }[] = [
  { id: 'weite-krone', label: 'Weite Krone', help: 'Breite, asymmetrische Krone über einer offenen Bildmitte.' },
  { id: 'seitlicher-zweig', label: 'Seitlicher Zweig', help: 'Schwere rechte Seite, ein Zweig ragt von links ins Bild.' },
  { id: 'haengender-garten', label: 'Hängender Garten', help: 'Hohe Krone mit vielen hängenden Seitentrieben.' },
];

export const ASPECTS: { id: Aspect; label: string; ratio: number }[] = [
  { id: '4:3', label: '4:3 quer', ratio: 4 / 3 },
  { id: '3:4', label: '3:4 hoch', ratio: 3 / 4 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:2', label: '3:2 quer', ratio: 3 / 2 },
  { id: '2:3', label: '2:3 hoch', ratio: 2 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: 'din-quer', label: 'DIN quer (√2:1)', ratio: Math.SQRT2 },
  { id: 'din-hoch', label: 'DIN hoch (1:√2)', ratio: 1 / Math.SQRT2 },
];

/**
 * Logische Fläche: 4:3 = 1200 × 900. Andere Seitenverhältnisse behalten die
 * Fläche (1 080 000 E²) bei einheitlicher Skalierung; Kreise bleiben Kreise.
 */
export function viewportFor(aspect: Aspect): { width: number; height: number } {
  if (aspect === '4:3') return { width: 1200, height: 900 };
  const ratio = ASPECTS.find((a) => a.id === aspect)!.ratio;
  const h = Math.sqrt(1080000 / ratio);
  return { width: Math.round(h * ratio), height: Math.round(h) };
}

/** Beschnittmodus: größtes Fenster des Seitenverhältnisses innerhalb 1200 × 900. */
export function cropWindowFor(aspect: Aspect, fx: number, fy: number): { x: number; y: number; width: number; height: number } {
  const ratio = ASPECTS.find((a) => a.id === aspect)!.ratio;
  let w = 1200;
  let h = 1200 / ratio;
  if (h > 900) {
    h = 900;
    w = 900 * ratio;
  }
  w = Math.round(w);
  h = Math.round(h);
  const x = Math.min(Math.max(fx * 1200 - w / 2, 0), 1200 - w);
  const y = Math.min(Math.max(fy * 900 - h / 2, 0), 900 - h);
  return { x, y, width: w, height: h };
}
