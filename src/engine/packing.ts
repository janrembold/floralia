/**
 * Kreisgruppen: lokale Packungen, Innenringe, Facetten, Samenstände.
 * Alle Koordinaten relativ zum Gruppenmittelpunkt, damit Größe und
 * Einzelskalierung um den Mittelpunkt wirken und nichts anderes verschieben.
 */

import { lineCircleClip } from './geom';
import { clamp, soft, type Rng } from './random';

export type CircleRole = 'outer' | 'body' | 'disc' | 'ring' | 'dot' | 'seed' | 'inner';

export interface GCircle {
  /** lokale ID innerhalb der Gruppe */
  key: string;
  dx: number;
  dy: number;
  r: number;
  role: CircleRole;
  /** Helligkeit 0 (tief) … 1 (hell), geometrisch bestimmt – keine Zufallsfarbe je Kreis */
  tone: number;
  /** stabiler Wert für Stilentscheidungen (leere Fassung ja/nein), unabhängig von Farbe */
  u: number;
}

export interface GLine {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type Family = 'main' | 'companion';

export interface GroupGeom {
  id: string;
  cx: number;
  cy: number;
  /** Außenradius der Gruppe */
  R: number;
  circles: GCircle[];
  /** Facettenlinien (relativ, liegen analytisch im Außenkreis) */
  lines: GLine[];
  family: Family;
  /** Rangwert für den Akzent (kleiner = eher Akzent), räumlich begründet */
  accentRank: number;
  /** immer Akzent (Begegnung: Endpunktpaare) */
  accentAlways?: boolean;
  /** Aktivierungsschwelle 0–1 */
  threshold: number;
  /** tragender Ast; Gruppe verschwindet mit ihm */
  anchor: string | null;
  /** Ebene: 'gruppen' oder 'saum' */
  layer: 'gruppen' | 'saum';
}

export interface PackOpts {
  R: number;
  n: number;
  /** 0–1 */
  spread: number;
  /** Mindestabstand als Anteil des lokalen Radius */
  gap: number;
  innerRings: number;
  /** Wahrscheinlichkeit einer erlaubten Überlappung */
  overlap: number;
  /** Anteil der Fläche, den große Kreise füllen sollen */
  fill: number;
  rng: Rng;
  /** kleine Kreise nur in ausgewählten Lücken (Sektoren) */
  selectiveFill: boolean;
}

/**
 * Lokale Packung: große Kreise zuerst, dann mittlere, kleine nur in
 * ausgewählten Lücken. Wenige erlaubte Überlappungen, gelegentlich
 * exzentrische Innenringe. Keine rekursive Kopie einer Rosette.
 */
export function packGroup(o: PackOpts): GCircle[] {
  const { R, rng } = o;
  const n = Math.max(1, Math.round(o.n));
  const rEq = R * Math.sqrt(o.fill / n);
  const radii: number[] = [];
  for (let i = 0; i < n; i++) {
    const z = soft(rng);
    radii.push(clamp(rEq * Math.exp(o.spread * 1.25 * z + o.spread * 0.35), R * 0.04, R * 0.62));
  }
  radii.sort((a, b) => b - a);
  const sectors = [rng() * Math.PI * 2, rng() * Math.PI * 2];
  const nSectors = rng() < 0.5 ? 1 : 2;
  const inSector = (a: number) => {
    for (let k = 0; k < nSectors; k++) {
      let d = Math.abs(a - sectors[k]) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < 0.8) return true;
    }
    return false;
  };
  const placed: GCircle[] = [];
  radii.forEach((r, i) => {
    const small = r < R * 0.13;
    for (let t = 0; t < 36; t++) {
      let x: number;
      let y: number;
      if (i === 0) {
        const a = rng() * Math.PI * 2;
        const d = (R - r) * 0.45 * rng();
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
      } else {
        const a = rng() * Math.PI * 2;
        const d = (R - r) * Math.sqrt(rng());
        x = Math.cos(a) * d;
        y = Math.sin(a) * d;
        if (o.selectiveFill && small && !inSector(a)) continue;
      }
      const allowOverlap = rng() < o.overlap;
      let ok = true;
      for (const q of placed) {
        if (q.role === 'inner') continue;
        const dd = Math.hypot(q.dx - x, q.dy - y);
        const need = allowOverlap ? (r + q.r) * 0.55 : (r + q.r) + o.gap * Math.min(r, q.r);
        if (dd < need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const tone = clamp(0.25 + 0.6 * (r / (R * 0.62)) + 0.1 * soft(rng), 0, 1);
      placed.push({ key: `k${i}`, dx: x, dy: y, r, role: r > R * 0.3 ? 'body' : small ? 'dot' : 'disc', tone, u: rng() });
      // Innenringe in größeren Kreisen, gelegentlich exzentrisch
      const rings = r > 5 ? Math.min(o.innerRings, Math.floor(r / 4)) : 0;
      if (rings > 0) {
        const ecc = rng() < 0.35;
        const ea = rng() * Math.PI * 2;
        for (let j = 0; j < rings; j++) {
          const rr = r * (0.74 - 0.17 * j);
          if (rr < 1) break;
          const off = ecc ? (r - rr) * (0.35 + 0.3 * rng()) : 0;
          placed.push({
            key: `k${i}r${j}`, dx: x + Math.cos(ea) * off, dy: y + Math.sin(ea) * off, r: rr, role: 'inner',
            tone: clamp(tone - 0.18 * (j + 1), 0, 1), u: rng(),
          });
        }
      }
      break;
    }
  });
  return placed;
}

/**
 * Facetten eines „aufgeschnittenen Minerals“: Tafelpolygon im Inneren,
 * Kanten von den Tafelecken zum Außenkreis und einige Sehnen. Jede Linie
 * wird analytisch am Außenkreis (Radius R um 0,0) beschnitten.
 */
export function facetLines(R: number, rng: Rng): GLine[] {
  const lines: GLine[] = [];
  const m = 5 + Math.floor(rng() * 3);
  const a0 = rng() * Math.PI * 2;
  const table: [number, number][] = [];
  for (let i = 0; i < m; i++) {
    const a = a0 + (i / m) * Math.PI * 2 + soft(rng) * 0.25;
    const rr = R * (0.38 + 0.14 * rng());
    table.push([Math.cos(a) * rr + R * 0.06, Math.sin(a) * rr - R * 0.04]);
  }
  for (let i = 0; i < m; i++) {
    const [x1, y1] = table[i];
    const [x2, y2] = table[(i + 1) % m];
    lines.push({ key: `t${i}`, x1, y1, x2, y2 });
  }
  // Kanten nach außen: Gerade durch die Tafelecke in gestreuter radialer Richtung, am Kreis beschnitten
  for (let i = 0; i < m; i++) {
    const [x, y] = table[i];
    const base = Math.atan2(y, x);
    const dir = base + soft(rng) * 0.5;
    const hit = lineCircleClip(x, y, Math.cos(dir), Math.sin(dir), 0, 0, R);
    if (!hit) continue;
    // der Schnittpunkt in Blickrichtung
    lines.push({ key: `s${i}`, x1: x, y1: y, x2: hit[2], y2: hit[3] });
  }
  // zwei bis drei durchgehende Sehnen
  const chords = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < chords; i++) {
    const px = soft(rng) * R * 0.5;
    const py = soft(rng) * R * 0.5;
    const a = rng() * Math.PI;
    const hit = lineCircleClip(px, py, Math.cos(a), Math.sin(a), 0, 0, R);
    if (hit) lines.push({ key: `c${i}`, x1: hit[0], y1: hit[1], x2: hit[2], y2: hit[3] });
  }
  return lines;
}

/** Samenstand: n Samen im goldenen Winkel auf einer Scheibe (Vogel-Modell). */
export function seedHead(R: number, n: number, seedR: number, rotation: number): GCircle[] {
  const GA = Math.PI * (3 - Math.sqrt(5));
  const out: GCircle[] = [];
  for (let i = 0; i < n; i++) {
    const rr = R * Math.sqrt((i + 0.5) / n);
    const a = i * GA + rotation;
    const s = seedR * (0.55 + 0.45 * Math.sqrt((i + 0.5) / n));
    out.push({ key: `s${i}`, dx: Math.cos(a) * rr, dy: Math.sin(a) * rr, r: s, role: 'seed', tone: clamp(0.2 + 0.5 * (i / n), 0, 1), u: ((i * 0.618034) % 1) });
  }
  return out;
}
