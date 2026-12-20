/**
 * Verbindliche, geordnete Szene. Vorschau (Canvas), PNG und SVG lesen
 * ausschließlich diese Struktur. Alle Zahlen sind endliche logische Einheiten.
 * Hilfsobjekte (Bahn, Griffe, Gruppenumrisse) liegen in `guides` und `groups`
 * und werden nie gezeichnet oder exportiert.
 */

export const SCENE_VERSION = 2;

export type LayerId = string;

export interface LayerInfo {
  id: LayerId;
  /** Deutscher Name für Ebenenpanels in Vektoreditoren. */
  label: string;
  /** Auswahl im Vektoreditor: Hintergrund oder Hauptmotiv. */
  group: 'background' | 'main';
}

interface Base {
  id: string;
  layer: LayerId;
  /** Gruppe oder Ast, zu dem das Element gehört (stabile ID) */
  parent?: string;
}

export interface CircleCmd extends Base {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  fill?: string;
  fillOpacity: number;
  stroke?: string;
  strokeOpacity: number;
  strokeWidth: number;
}

export interface LineCmd extends Base {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeOpacity: number;
  strokeWidth: number;
}

/** Offene Kurve aus kubischen Bézierstücken: x0,y0, dann je Stück c1x,c1y,c2x,c2y,x,y. Nur Kontur. */
export interface CurveCmd extends Base {
  kind: 'curve';
  points: number[];
  stroke: string;
  strokeOpacity: number;
  strokeWidth: number;
}

/** Geschlossene, gefüllte Fläche (verjüngte Astsilhouette). */
export interface PolygonCmd extends Base {
  kind: 'polygon';
  /** x0,y0,x1,y1,… */
  points: number[];
  fill: string;
  fillOpacity: number;
  /** Schmalste Breite der Silhouette in logischen Einheiten (Druckvorprüfung). */
  minWidth: number;
}

export type DrawCmd = CircleCmd | LineCmd | CurveCmd | PolygonCmd;

/** Abbildung logischer Motivkoordinaten: x' = x * scale + tx, y' = y * scale + ty. */
export interface ArtTransform {
  scale: number;
  tx: number;
  ty: number;
}

export interface SceneStats {
  /** aktive Äste bzw. Verbindungslinien */
  activeBranches: number;
  /** aktive Kreisgruppen */
  groups: number;
  circles: number;
  /** Kreise mit Füllung oder Kontur, die tatsächlich sichtbar sein können */
  visibleCircles: number;
  /** am geschützten Freiraum verkleinerte oder entfallene Kreise */
  limitedCircles: number;
}

/** Auswählbare Kreisgruppe (nur für die Oberfläche, nicht gezeichnet). */
export interface GroupInfo {
  id: string;
  cx: number;
  cy: number;
  r: number;
  /** Anzahl Kreise der Gruppe, die am Freiraum begrenzt wurden */
  limited: number;
  pinned: boolean;
  scale: number;
  /** IDs aktiver Nachbargruppen, mit denen sich die Gruppe nach Skalierung überschneidet */
  overlaps: string[];
}

/** Hilfsgeometrie für Griffe und die gestrichelte Bahn in der Vorschau. Nie im Export. */
export interface Guides {
  /** Mittellinie der Bahn: x,y,halbe Breite je Punkt */
  path: number[];
  handles: { role: HandleRole; index: number; x: number; y: number }[];
  /** Verschiebung der Bahngriffe gegenüber den gespeicherten Bahnpunkten (normalisiert; Begegnung: Feldverhältnis) */
  pathOffset: { x: number; y: number };
  /** Griffe aus Benutzereingaben (true) oder automatisch aus dem Seed (false) */
  manual: Record<HandleRole, boolean>;
}

export type HandleRole = 'bahn' | 'start' | 'startB' | 'zentrum' | 'schwerpunkt';

export interface Scene {
  version: number;
  generator: string;
  kind: string;
  viewport: { width: number; height: number };
  paper: string;
  transform: ArtTransform;
  layers: LayerInfo[];
  commands: DrawCmd[];
  stats: SceneStats;
  groups: GroupInfo[];
  guides: Guides;
  /** Hinweise für die Oberfläche */
  notes: string[];
}

export function applyTransform(t: ArtTransform, x: number, y: number): [number, number] {
  return [x * t.scale + t.tx, y * t.scale + t.ty];
}

/** Geometrie-Fingerabdruck: IDs, Ebenen, Koordinaten, Radien – ohne Farben, Deckkraft und Strichstärken. */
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
  n(scene.transform.scale);
  n(scene.transform.tx);
  n(scene.transform.ty);
  for (const c of scene.commands) {
    feed(c.id + c.layer + (c.parent ?? ''));
    if (c.kind === 'circle') {
      n(c.cx); n(c.cy); n(c.r);
    } else if (c.kind === 'line') {
      n(c.x1); n(c.y1); n(c.x2); n(c.y2);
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
      if (c.kind === 'curve') bad(c.strokeWidth, 'stroke-width', c.id);
    }
  }
}
