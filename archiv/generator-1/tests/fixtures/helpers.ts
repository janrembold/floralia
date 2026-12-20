import { generateStudio } from '../../src/engine/studio';
import { STUDIO_DEFAULTS, type StudioParams, type StudioSettings } from '../../src/engine/params';
import type { CircleCmd, DrawCmd, PolygonCmd, Scene } from '../../src/engine/scene';

export function studio(over: Partial<StudioSettings> = {}, params: Partial<StudioParams> = {}): Scene {
  return generateStudio({ ...STUDIO_DEFAULTS, ...over, params: { ...STUDIO_DEFAULTS.params, ...(over.params ?? {}), ...params } });
}
export const circles = (s: Scene, layer?: string) => s.commands.filter((c): c is CircleCmd => c.kind === 'circle' && (!layer || c.layer === layer));
export const polys = (s: Scene, layer?: string) => s.commands.filter((c): c is PolygonCmd => c.kind === 'polygon' && (!layer || c.layer === layer));
export const byId = <T extends DrawCmd>(cmds: T[]) => new Map<string, T>(cmds.map((c) => [c.id, c]));
export const bloomIds = (s: Scene) => new Set(circles(s, 'blossoms').map((c) => c.parent!));
