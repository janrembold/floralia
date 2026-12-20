/// <reference lib="webworker" />
import { generateScene, type GenerateRequest } from '../engine';

/** Worker: erzeugt Szenen abseits des UI-Threads. Jede Anfrage trägt eine fortlaufende ID. */
self.onmessage = (ev: MessageEvent<{ id: number; req: GenerateRequest }>) => {
  const { id, req } = ev.data;
  try {
    const scene = generateScene(req);
    (self as unknown as Worker).postMessage({ id, scene });
  } catch (err) {
    const e = err as Error;
    (self as unknown as Worker).postMessage({ id, error: { name: e.name, message: e.message } });
  }
};
