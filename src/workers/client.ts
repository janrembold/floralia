import { generateScene, requestKey, type GenerateRequest } from '../engine';
import type { Scene } from '../engine/scene';

/**
 * Client für den Generator-Worker. Anfragen erhalten eine fortlaufende ID;
 * veraltete Antworten werden verworfen. Ohne Worker (z. B. in Tests) wird
 * synchron erzeugt. Ergebnisse werden je Zustand zwischengespeichert, damit
 * der Export exakt dieselbe Szene wie die finale Vorschau verwendet.
 */
export interface SceneResult {
  key: string;
  scene?: Scene;
  error?: { name: string; message: string };
}

export class GeneratorClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { key: string; resolve: (r: SceneResult) => void }>();
  private cache = new Map<string, SceneResult>();

  constructor() {
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./generate.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (ev) => this.onMessage(ev.data);
        this.worker.onerror = () => {
          // Fällt auf synchrone Erzeugung zurück
          this.worker?.terminate();
          this.worker = null;
          for (const [, p] of this.pending) p.resolve(this.runSync(p.key));
          this.pending.clear();
        };
      } catch {
        this.worker = null;
      }
    }
  }

  private requests = new Map<string, GenerateRequest>();

  private runSync(key: string): SceneResult {
    const req = this.requests.get(key)!;
    try {
      const res = { key, scene: generateScene(req) };
      this.remember(res);
      return res;
    } catch (err) {
      const e = err as Error;
      return { key, error: { name: e.name, message: e.message } };
    }
  }

  private remember(r: SceneResult) {
    this.cache.set(r.key, r);
    if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value as string);
  }

  private onMessage(data: { id: number; scene?: Scene; error?: SceneResult['error'] }) {
    const p = this.pending.get(data.id);
    if (!p) return;
    this.pending.delete(data.id);
    const res: SceneResult = { key: p.key, scene: data.scene, error: data.error };
    if (res.scene) this.remember(res);
    p.resolve(res);
  }

  /** Liefert die Szene für genau diesen Zustand. */
  generate(req: GenerateRequest): Promise<SceneResult> {
    const key = requestKey(req);
    this.requests.set(key, req);
    if (this.requests.size > 64) this.requests.delete(this.requests.keys().next().value as string);
    const hit = this.cache.get(key);
    if (hit) return Promise.resolve(hit);
    if (!this.worker) return Promise.resolve(this.runSync(key));
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, { key, resolve });
      this.worker!.postMessage({ id, req });
    });
  }

  /** Letzte vergebene Anfrage-ID – Antworten mit kleinerer ID gelten als veraltet. */
  get latestId() {
    return this.seq;
  }

  dispose() {
    this.worker?.terminate();
  }
}
