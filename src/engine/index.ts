import { generateScene } from './generate';
import type { Settings } from './params';
import type { Scene } from './scene';

export type GenerateRequest = { settings: Settings };

/** Projektzustand → geordnete Szene. Eine verbindliche Szene je Zustand. */
export function generate(req: GenerateRequest): Scene {
  return generateScene(req.settings);
}

export function requestKey(req: GenerateRequest): string {
  return JSON.stringify(req);
}
