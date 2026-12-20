/**
 * Verbindliche Szenenbeschreibung. Beide Renderer (Canvas und SVG) lesen
 * ausschließlich diese Struktur. Alle Zahlen sind endliche logische Einheiten.
 */

export const SCENE_VERSION = 1;

export type BaseLayerId =
  | 'classic-light'
  | 'classic-smoke'
  | 'classic-main'
  | 'silhouette'
  | 'smoke'
  | 'branches'
  | 'blossoms'
  | 'foreground';

/** Bei mehreren Pflanzen erhält jede Pflanze eigene Ebenen: p{Pflanzen-ID}-{Ebene}. */
export type LayerId = BaseLayerId | `p${number}-${BaseLayerId}`;

export interface LayerInfo {
  id: LayerId;
  /** Deutscher Name für Ebenenpanels in Vektoreditoren. */
  label: string;
  /** Zuordnung für die Auswahl: Hintergrund oder Hauptbaum. */
  group: 'background' | 'main';
}

export interface CircleCmd {
  kind: 'circle';
  id: string;
  layer: LayerId;
  parent?: string;
  cx: number;
  cy: number;
  r: number;
  fill?: string;
  fillOpacity: number;
  stroke?: string;
  strokeOpacity: number;
  strokeWidth: number;
}

export interface LineCmd {
  kind: 'line';
  id: string;
  layer: LayerId;
  parent?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeOpacity: number;
  strokeWidth: number;
}

/** Geschlossenes, gefülltes Astpolygon (verjüngte Silhouette). */
export interface PolygonCmd {
  kind: 'polygon';
  id: string;
  layer: LayerId;
  parent?: string;
  /** x0,y0,x1,y1,… */
  points: number[];
  fill: string;
  fillOpacity: number;
  /** Schmalste Breite der Silhouette in logischen Einheiten (für die Druckvorprüfung). */
  minWidth: number;
}

export type DrawCmd = CircleCmd | LineCmd | PolygonCmd;

/** Abbildung logischer Motivkoordinaten: x' = x * scale + tx, y' = y * scale + ty. */
export interface ArtTransform {
  scale: number;
  tx: number;
  ty: number;
}

export interface SceneStats {
  activeBranches: number;
  mainBlossoms: number;
  circles: number;
  /** Kreise mit Füllung oder Kontur, die tatsächlich sichtbar sein können. */
  visibleCircles: number;
}

export interface Scene {
  version: number;
  generator: string;
  mode: 'classic' | 'studio';
  viewport: { width: number; height: number };
  paper: string;
  transform: ArtTransform;
  layers: LayerInfo[];
  commands: DrawCmd[];
  stats: SceneStats;
  /** Hinweise für die Oberfläche, z. B. warum keine Blüten sichtbar sind. */
  notes: string[];
}

export function applyTransform(t: ArtTransform, x: number, y: number): [number, number] {
  return [x * t.scale + t.tx, y * t.scale + t.ty];
}

/** Geometrie-Fingerabdruck: IDs, Koordinaten, Radien, Ebenen – ohne Farben und Deckkraft. */
export function geometryHash(scene: Scene): string {
  let h = 0x811c9dc5;
  const feed = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const n = (v: number) => feed(v.toFixed(6) + ',');
  n(scene.viewport.width);
  n(scene.viewport.height);
  for (const c of scene.commands) {
    feed(c.id + c.layer + (c.parent ?? ''));
    if (c.kind === 'circle') {
      n(c.cx); n(c.cy); n(c.r); n(c.strokeWidth);
    } else if (c.kind === 'line') {
      n(c.x1); n(c.y1); n(c.x2); n(c.y2); n(c.strokeWidth);
    } else {
      for (const p of c.points) n(p);
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function assertFiniteScene(scene: Scene): void {
  const bad = (v: number, what: string, id: string) => {
    if (!Number.isFinite(v)) throw new Error(`Ungültige Zahl (${what}) in ${id}`);
  };
  for (const c of scene.commands) {
    if (c.kind === 'circle') {
      bad(c.cx, 'cx', c.id); bad(c.cy, 'cy', c.id); bad(c.r, 'r', c.id);
      if (!(c.r > 0)) throw new Error(`Ungültiger Radius in ${c.id}`);
      bad(c.strokeWidth, 'stroke-width', c.id);
      bad(c.fillOpacity, 'fill-opacity', c.id); bad(c.strokeOpacity, 'stroke-opacity', c.id);
    } else if (c.kind === 'line') {
      bad(c.x1, 'x1', c.id); bad(c.y1, 'y1', c.id); bad(c.x2, 'x2', c.id); bad(c.y2, 'y2', c.id);
      bad(c.strokeWidth, 'stroke-width', c.id);
    } else {
      for (const p of c.points) bad(p, 'point', c.id);
    }
  }
}
