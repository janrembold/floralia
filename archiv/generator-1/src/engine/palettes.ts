import { HEX_RE, hexToOklch, mixClassic, mixOklab, oklchToHex } from './color';

/**
 * Zwölf Farbwelten: vier klassische Reihen (je zehn Töne) und acht
 * Vierergruppen nach Sanzō Wada (digitale Näherungen, deutsche Arbeitstitel).
 * Referenz: https://wadacolors.com/combinations/{nummer}/ – alle Werte liegen lokal vor.
 */

export interface PaletteDef {
  id: string;
  name: string;
  kind: 'classic' | 'wada' | 'custom';
  /** Wada-Nummer */
  no?: number;
  /** Vier Grundfarben (Wada) bzw. vier Anzeige-Farbfelder (klassische Reihen). */
  inks: string[];
  /** Zehnerreihe, nur für klassische Reihen. */
  row?: string[];
  /** Bewusste Rollenzuordnung für Studio. */
  roles: { main: string; companion: string; accent: string; structure: string; paperBase: string };
}

const row = (s: string) => s.split(' ').map((b) => '#' + b);

export const CLASSIC_ROWS: string[][] = [
  row('210f1b 510e22 92142a c42d33 d84b67 e57681 eb998b f5b69a f9d7c3 fff2dc'),
  row('10162e 182e57 214682 3566a0 4488a6 83b1c2 97c1bc c4d7cc eedac2 fff9ea'),
  row('2b1d21 632622 95301a c35423 df8021 e7a139 e8b969 e4cf9c fae2af fff4de'),
  row('171418 29262a 383539 555155 706f6d 918e89 afa9a4 cac5bc e8e4de fffaf4'),
];
export const CLASSIC_PAPERS = ['#e1d6cb', '#e2e4e0', '#efe3ce', '#e8e5de'];
export const CLASSIC_RINGS_MAIN = ['#155f68', '#163961', '#712041', '#9b5725', '#335835', '#2c1622'];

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

/** Studio-Rollen je Wada-Kombination: [Haupt, Begleit, Akzent, Struktur, Papierbasis] als Index in die vier Farben. */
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

export const PALETTES: PaletteDef[] = [
  {
    id: 'kamelie', name: 'Kamelie', kind: 'classic', row: CLASSIC_ROWS[0],
    inks: [0, 3, 5, 8].map((i) => CLASSIC_ROWS[0][i]),
    roles: { main: '#c42d33', companion: '#eb998b', accent: '#510e22', structure: '#210f1b', paperBase: CLASSIC_PAPERS[0] },
  },
  {
    id: 'indigo', name: 'Indigo', kind: 'classic', row: CLASSIC_ROWS[1],
    inks: [0, 3, 5, 8].map((i) => CLASSIC_ROWS[1][i]),
    roles: { main: '#3566a0', companion: '#97c1bc', accent: '#eedac2', structure: '#10162e', paperBase: CLASSIC_PAPERS[1] },
  },
  {
    id: 'herbstgold', name: 'Herbstgold', kind: 'classic', row: CLASSIC_ROWS[2],
    inks: [0, 3, 5, 8].map((i) => CLASSIC_ROWS[2][i]),
    roles: { main: '#c35423', companion: '#e7a139', accent: '#632622', structure: '#2b1d21', paperBase: CLASSIC_PAPERS[2] },
  },
  {
    id: 'tusche', name: 'Tusche', kind: 'classic', row: CLASSIC_ROWS[3],
    inks: [0, 3, 5, 8].map((i) => CLASSIC_ROWS[3][i]),
    roles: { main: '#555155', companion: '#afa9a4', accent: '#29262a', structure: '#171418', paperBase: CLASSIC_PAPERS[3] },
  },
  ...WADA.map(([no, name, hex]): PaletteDef => {
    const inks = hex.split(' ').map((v) => '#' + v);
    const [m, c, a, s, p] = WADA_ROLES[no];
    return {
      id: 'wada-' + no, name, kind: 'wada', no, inks,
      roles: { main: inks[m], companion: inks[c], accent: inks[a], structure: inks[s], paperBase: inks[p] },
    };
  }),
];

export function paletteLabel(p: PaletteDef): string {
  return p.kind === 'wada' ? `${p.name} · ${p.no}` : p.name;
}

export function paletteIndex(id: string): number {
  return PALETTES.findIndex((p) => p.id === id);
}

export function makeCustomPalette(colors: string[], name = 'Eigene Palette'): PaletteDef {
  if (colors.length !== 4 || !colors.every((c) => HEX_RE.test(c))) {
    throw new Error('Eine eigene Palette braucht genau vier Farben im Format #RRGGBB.');
  }
  const inks = colors.map((c) => c.toLowerCase());
  // Struktur = dunkelste Farbe, Papier = hellste Farbe
  const byL = [...inks].sort((a, b) => hexToOklch(a)[0] - hexToOklch(b)[0]);
  return {
    id: 'custom', name, kind: 'custom', inks,
    roles: { main: inks[0], companion: inks[1], accent: inks[2], structure: byL[0], paperBase: byL[3] },
  };
}

/* ------------------------------------------------------------------ */
/* Klassik: exakte Farbableitung der Referenz                          */
/* ------------------------------------------------------------------ */

export interface ClassicColors {
  paper: string;
  ink: string;
  light: string;
  /** colors[0..3] klassische Reihen, colors[idx] ggf. Wada-Reihe */
  colors: string[][];
  set: { inks: string[] } | null;
}

export function classicColors(idx: number): ClassicColors {
  const def = PALETTES[idx];
  const set = def.kind === 'wada' ? { inks: def.inks } : null;
  const inks = set?.inks;
  const paperSet = set ? mixClassic(inks![2], '#fff9ee', 0.77) : null;
  const ink = set ? mixClassic(inks![3], '#171421', 0.68) : '#221d23';
  const light = set ? mixClassic(paperSet!, '#ffffff', 0.8) : '#fff9ec';
  const paper = paperSet || CLASSIC_PAPERS[idx];
  const colors: string[][] = CLASSIC_ROWS.map((r) => [...r]);
  if (set) {
    const [a, b, d] = inks!;
    colors[idx] = [ink, mixClassic(ink, a, 0.5), a, a, mixClassic(a, b, 0.42), b, d, d, mixClassic(d, paperSet!, 0.46), light];
    colors[3] = colors[3].map((_, i) => mixClassic(ink, paperSet!, i / 10));
  }
  return { paper, ink, light, colors, set };
}

/* ------------------------------------------------------------------ */
/* Studio: Rollen, Tonleitern in OKLCH                                 */
/* ------------------------------------------------------------------ */

export interface StudioColors {
  paper: string;
  ink: string;
  /** Rauchgrau: stark entsättigter Mittelton aus Papier und Tinte */
  smoke: string;
  smokeRing: string;
  /** Sehr helle Silhouette */
  silhouette: string;
  /** Tonleitern je Familie: 0 Haupt, 1 Begleit, 2 Akzent; Index 0 = tief, 10 = hell */
  ramps: string[][];
  /** Konturfarben je Familie */
  rings: string[][];
}

function ramp(base: string, paperL: number): string[] {
  const [Lb, Cb, h] = hexToOklch(base);
  // Hellstes Ende bleibt sichtbar vom Papier getrennt (mindestens 0,07 L Abstand)
  const Lmax = Math.min(0.94, paperL - 0.07);
  const LbAdj = Math.min(Lb, paperL - 0.13);
  const Lmin = Math.max(0.2, LbAdj - 0.3);
  const out: string[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    let L: number;
    let C: number;
    if (t <= 0.5) {
      const u = t / 0.5;
      L = Lmin + (LbAdj - Lmin) * u;
      C = Cb * (0.9 + 0.15 * u);
    } else {
      const u = (t - 0.5) / 0.5;
      L = LbAdj + (Lmax - LbAdj) * u;
      C = Cb * (1.05 - 0.6 * u);
    }
    out.push(oklchToHex(L, Math.max(0, C), h));
  }
  return out;
}

export function studioColors(def: PaletteDef): StudioColors {
  const { main, companion, accent, structure, paperBase } = def.roles;
  const paper = def.kind === 'classic' ? paperBase : mixOklab(paperBase, '#fff9ee', 0.72);
  const paperL = hexToOklch(paper)[0];
  const ink = mixOklab(structure, '#16121a', 0.7);
  const smokeBase = mixOklab(ink, paper, 0.62);
  const [sl, , sh] = hexToOklch(smokeBase);
  const smoke = oklchToHex(sl, 0.012, sh);
  const smokeRing = oklchToHex(sl - 0.12, 0.015, sh);
  const silhouette = oklchToHex(Math.min(0.995, paperL + 0.035), hexToOklch(paper)[1] * 0.5, hexToOklch(paper)[2]);
  const ramps = [ramp(main, paperL), ramp(companion, paperL), ramp(accent, paperL)];
  const rings = ramps.map((r, fam) => [r[1], r[3], mixOklab(ink, r[2], 0.35), fam === 0 ? ramps[2][4] : ramps[0][3]]);
  return { paper, ink, smoke, smokeRing, silhouette, ramps, rings };
}
