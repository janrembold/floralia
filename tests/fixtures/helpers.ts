import { generate } from '../../src/engine';
import { defaultSettings, type Kind, type Params, type Settings } from '../../src/engine/params';
import type { CircleCmd, DrawCmd, PolygonCmd, Scene } from '../../src/engine/scene';

export const KIND_IDS: Kind[] = ['mineral', 'sonne', 'begegnung'];

export function settings(kind: Kind, over: Partial<Settings> = {}, params: Partial<Params> = {}): Settings {
  const d = defaultSettings(kind, over.seed);
  return { ...d, ...over, params: { ...d.params, ...(over.params ?? {}), ...params } };
}

export function scene(kind: Kind, over: Partial<Settings> = {}, params: Partial<Params> = {}): Scene {
  return generate({ settings: settings(kind, over, params) });
}

export const circles = (s: Scene, layerPrefix?: string) => s.commands.filter((c): c is CircleCmd => c.kind === 'circle' && (!layerPrefix || c.layer.startsWith(layerPrefix)));
export const polys = (s: Scene, layerPrefix?: string) => s.commands.filter((c): c is PolygonCmd => c.kind === 'polygon' && (!layerPrefix || c.layer.startsWith(layerPrefix)));
export const byId = <T extends DrawCmd>(cmds: T[]) => new Map<string, T>(cmds.map((c) => [c.id, c]));
/** IDs der aktiven Kreisgruppen (Eltern der Kreise in den Gruppenebenen) */
export const groupIds = (s: Scene) => new Set(s.groups.map((g) => g.id));
