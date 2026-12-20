import { HEX_RE, hexToOklch, mixOklab, oklchToHex } from './color';

/**
 * Farbwelten.
 *
 * - Sechs neue Edelstein-Welten (Turmalin, Mondstein, Saphir & Kupfer, Madeira,
 *   Alexandrit, Padparadscha). Ihre sRGB-Werte sind gestalterische Ausgangswerte
 *   aus dem Änderungsauftrag für Floralia Studio 2.0 und wurden eigens für die
 *   drei Startmotive definiert. Jede Zeile ist eine zusammengehörige Welt.
 * - Die zwölf bisherigen Farbwelten bleiben wählbar: vier Floralia-Reihen
 *   (eigene Werte aus Generator 1) und acht Vierergruppen nach Sanzō Wada
 *   (digitale Näherungen, deutsche Arbeitstitel). Quelle der Wada-Werte:
 *   https://wadacolors.com/combinations/{nummer}/ – alle Werte liegen lokal vor.
 */

export type PaletteKind = 'gem' | 'classic' | 'wada' | 'custom';

export interface PaletteRoles {
  /** Papier. Bei älteren Welten aus der Papierbasis abgeleitet. */
  paper: string;
  structure: string;
  main: string;
  companion: string;
  accent: string;
}

export interface PaletteDef {
  id: string;
  name: string;
  kind: PaletteKind;
  /** Wada-Nummer */
  no?: number;
  /** Anzeige-Farbfelder */
  inks: string[];
  roles: PaletteRoles;
  /** Herkunft der Farbwerte */
  source: string;
}

const hexes = (s: string) => s.split(' ').map((b) => '#' + b.toLowerCase());

const GEM_SOURCE = 'Floralia Studio 2.0, Änderungsauftrag (gestalterische Ausgangswerte, eigens definiert)';

/** Papier · Struktur · Haupt · Begleit · Akzent */
const GEMS: [string, string, string][] = [
  ['turmalin', 'Turmalin', 'F3F1E6 163D39 14796E 85B69C AE345B'],
  ['mondstein', 'Mondstein', '172237 91A7BE DAE8E7 8F9AC6 F1B66C'],
  ['saphir-kupfer', 'Saphir & Kupfer', 'F5F0E5 182E48 285B88 BE6945 D8A453'],
  ['madeira', 'Madeira', 'F7EDD8 4E2E2B B65421 E4A632 467675'],
  ['alexandrit', 'Alexandrit', 'ECEDE5 243942 326D65 765581 CF8875'],
  ['padparadscha', 'Padparadscha', 'F9F0E8 583943 CA5864 EE9A69 547778'],
];

const CLASSIC_ROWS: string[][] = [
  hexes('210f1b 510e22 92142a c42d33 d84b67 e57681 eb998b f5b69a f9d7c3 fff2dc'),
  hexes('10162e 182e57 214682 3566a0 4488a6 83b1c2 97c1bc c4d7cc eedac2 fff9ea'),
  hexes('2b1d21 632622 95301a c35423 df8021 e7a139 e8b969 e4cf9c fae2af fff4de'),
  hexes('171418 29262a 383539 555155 706f6d 918e89 afa9a4 cac5bc e8e4de fffaf4'),
];
const CLASSIC_PAPERS = ['#e1d6cb', '#e2e4e0', '#efe3ce', '#e8e5de'];
const CLASSIC: [string, string, number, PaletteRoles][] = [
  ['kamelie', 'Kamelie', 0, { paper: CLASSIC_PAPERS[0], main: '#c42d33', companion: '#eb998b', accent: '#510e22', structure: '#210f1b' }],
  ['indigo', 'Indigo', 1, { paper: CLASSIC_PAPERS[1], main: '#3566a0', companion: '#97c1bc', accent: '#eedac2', structure: '#10162e' }],
  ['herbstgold', 'Herbstgold', 2, { paper: CLASSIC_PAPERS[2], main: '#c35423', companion: '#e7a139', accent: '#632622', structure: '#2b1d21' }],
  ['tusche', 'Tusche', 3, { paper: CLASSIC_PAPERS[3], main: '#555155', companion: '#afa9a4', accent: '#29262a', structure: '#171418' }],
];

const WADA: [number, string, string][] = [
  [241, 'Kaki & Schiefer', 'DB3815 FFF3B2 D0B16C 527177'],
  [256, 'Mandarine & Jade', 'EFAE8D ED7100 008E5C 191110'],
  [271, 'Granatapfel & Teich', 'BC0B50 A0D2A8 008F97 0B2F2C'],
  [287, 'Frühlingshimmel', 'ED7E92 CFB948 B4DAE9 83CCD2'],
  [308, 'Ahorn & Minze', 'D6B8AA CF2438 D86310 A0D2A8'],
  [324, 'Blauregen', 'B31831 5981B5 A966A2 C0C7C6'],
  [330, 'Meeresnebel', 'CED19B C8E7E9 A2B2CD 008F97'],
  [339, 'Abend am Hafen', 'DCAB77 D86310 B0CFD7 373F68'],
];
/** Rollen je Wada-Kombination: [Haupt, Begleit, Akzent, Struktur, Papierbasis] als Index in die vier Farben (aus Generator 1 übernommen). */
const WADA_ROLES: Record<number, [number, number, number, number, number]> = {
  241: [0, 2, 3, 3, 1],
  256: [1, 0, 2, 3, 0],
  271: [0, 1, 2, 3, 1],
  287: [0, 3, 1, 3, 2],
  308: [1, 2, 3, 1, 0],
  324: [2, 1, 0, 1, 3],
  330: [2, 0, 3, 3, 1],
  339: [1, 0, 2, 3, 2],
};

/** Papier älterer Welten: Papierbasis zu 72 % zu warmem Weiß gemischt (wie Generator 1). */
const derivePaper = (base: string) => mixOklab(base, '#fff9ee', 0.72);

export const PALETTES: PaletteDef[] = [
  ...GEMS.map(([id, name, hex]): PaletteDef => {
    const [paper, structure, main, companion, accent] = hexes(hex);
    return { id, name, kind: 'gem', inks: [paper, structure, main, companion, accent], roles: { paper, structure, main, companion, accent }, source: GEM_SOURCE };
  }),
  ...CLASSIC.map(([id, name, row, roles]): PaletteDef => ({
    id, name, kind: 'classic', inks: [0, 3, 5, 8].map((i) => CLASSIC_ROWS[row][i]), roles, source: 'Floralia Generator 1 (eigene Farbreihe)',
  })),
  ...WADA.map(([no, name, hex]): PaletteDef => {
    const inks = hexes(hex);
    const [m, c, a, s, p] = WADA_ROLES[no];
    return {
      id: 'wada-' + no, name, kind: 'wada', no, inks,
      roles: { main: inks[m], companion: inks[c], accent: inks[a], structure: inks[s], paper: derivePaper(inks[p]) },
      source: `Digitale Näherung nach Sanzō Wada, A Dictionary of Color Combinations, Nr. ${no} (https://wadacolors.com/combinations/${no}/)`,
    };
  }),
];

export const NEUTRAL_PALETTE_ID = 'tusche';

export function paletteLabel(p: PaletteDef): string {
  return p.kind === 'wada' ? `${p.name} · ${p.no}` : p.name;
}

export const CUSTOM_ROLE_LABELS = ['Papier', 'Struktur', 'Hauptfarbe', 'Begleitfarbe', 'Akzent'] as const;
export const CUSTOM_DEFAULT = ['#f4efe6', '#2a2630', '#3e6f8e', '#c98a5a', '#b5344c'];

export function makeCustomPalette(colors: string[]): PaletteDef {
  if (colors.length !== 5 || !colors.every((c) => HEX_RE.test(c))) {
    throw new Error('Eine eigene Palette braucht genau fünf Farben im Format #RRGGBB (Papier, Struktur, Haupt, Begleit, Akzent).');
  }
  const [paper, structure, main, companion, accent] = colors.map((c) => c.toLowerCase());
  return { id: 'custom', name: 'Eigene Palette', kind: 'custom', inks: [paper, structure, main, companion, accent], roles: { paper, structure, main, companion, accent }, source: 'vom Nutzer festgelegt' };
}

export function resolvePalette(paletteId: string, customColors: string[]): PaletteDef {
  if (paletteId === 'custom') return makeCustomPalette(customColors);
  return PALETTES.find((p) => p.id === paletteId) ?? PALETTES[0];
}

/* ------------------------------------------------------------------ */
/* Aufgelöste Farben: Tonleitern in OKLCH                              */
/* ------------------------------------------------------------------ */

export interface ResolvedColors {
  paper: string;
  structure: string;
  /** feine Linienfarbe für Hintergrundlinien */
  faint: string;
  /** Tonleitern 0 = tief … 10 = hell, je Rolle */
  main: string[];
  companion: string[];
  accent: string[];
  /** true bei dunklem Papier (Mondstein): helle Töne tragen das Bild */
  darkPaper: boolean;
}

/**
 * Tonleiter um eine Grundfarbe. Interpolation in OKLCH; außerhalb des
 * sRGB-Gamuts reduziert oklchToHex nur die Sättigung. Index 5 ist die
 * Grundfarbe selbst (bis auf Gamut-Rundung). Die Enden halten Abstand zum
 * Papier, damit auch der hellste bzw. dunkelste Ton sichtbar bleibt.
 */
function ramp(base: string, paperL: number, dark: boolean): string[] {
  const [Lb, Cb, h] = hexToOklch(base);
  const lo = dark ? Math.max(paperL + 0.1, Lb - 0.28) : Math.max(0.18, Lb - 0.3);
  const hi = dark ? Math.min(0.97, Lb + 0.14) : Math.min(paperL - 0.07, Lb + 0.3);
  const L0 = Math.min(lo, Lb);
  const L1 = Math.max(hi, Lb);
  const out: string[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    let L: number;
    let C: number;
    if (t <= 0.5) {
      const u = t / 0.5;
      L = L0 + (Lb - L0) * u;
      C = Cb * (0.88 + 0.12 * u);
    } else {
      const u = (t - 0.5) / 0.5;
      L = Lb + (L1 - Lb) * u;
      C = Cb * (1 - 0.55 * u);
    }
    out.push(i === 5 ? base : oklchToHex(L, Math.max(0, C), h));
  }
  return out;
}

export function resolveColors(def: PaletteDef): ResolvedColors {
  const { paper, structure, main, companion, accent } = def.roles;
  const paperL = hexToOklch(paper)[0];
  const dark = paperL < 0.5;
  return {
    paper,
    structure,
    faint: mixOklab(structure, paper, 0.45),
    main: ramp(main, paperL, dark),
    companion: ramp(companion, paperL, dark),
    accent: ramp(accent, paperL, dark),
    darkPaper: dark,
  };
}

/** Grauwert gleicher OKLab-Helligkeit (für den Graustufenmodus der Vorschau). */
export function toGray(hex: string): string {
  const [L] = hexToOklch(hex);
  return oklchToHex(L, 0, 0);
}
