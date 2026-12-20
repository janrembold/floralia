import { generateClassic, type ClassicSettings } from './classic';
import { generateComposite } from './studio';
import type { StudioSettings } from './params';
import type { Scene } from './scene';

export type GenerateRequest = { mode: 'classic'; classic: ClassicSettings } | { mode: 'studio'; studio: StudioSettings };

/** Projektzustand → Geometrie → Farbzuweisung → geordnete Szene. Eine verbindliche Szene je Zustand. */
export function generateScene(req: GenerateRequest): Scene {
  return req.mode === 'classic' ? generateClassic(req.classic) : generateComposite(req.studio);
}

export function requestKey(req: GenerateRequest): string {
  return JSON.stringify(req);
}
