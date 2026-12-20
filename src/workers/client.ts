import { generate, requestKey, type GenerateRequest } from '../engine';
import type { Scene } from '../engine/scene';

/**
 * Client für den Generator-Worker.
 *
 * - Es läuft höchstens ein Auftrag; weitere Aufträge warten, und von den
 *   wartenden bleibt nur der jüngste übrig (ältere werden als „verworfen“
 *   beantwortet).
 * - Ein endgültiger Auftrag (Loslassen eines Reglers, Export) bricht einen
 *   laufenden, veralteten Auftrag ab: der Worker wird beendet und neu
 *   gestartet. Vorschauaufträge während des Ziehens warten dagegen, damit
 *   die Vorschau nicht verhungert.
 * - Ohne Worker (Tests, Skripte) wird synchron erzeugt.
 */
export interface SceneResult {
  key: string;
  scene?: Scene;
  error?: { name: string; message: string; reducible?: string[] };
  /** durch einen neueren Auftrag ersetzt oder abgebrochen */
  cancelled?: boolean;
}

type Job = { id: number; key: string; req: GenerateRequest; final: boolean; resolve: (r: SceneResult) => void };

export interface WorkerLike {
  postMessage(msg: unknown): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export class GeneratorClient {
  private worker: WorkerLike | null = null;
  private seq = 0;
  private running: Job | null = null;
  private waiting: Job[] = [];
  private cache = new Map<string, SceneResult>();
  /** Anzahl abgebrochener laufender Aufträge (für Tests und Anzeige) */
  aborted = 0;

  /**
   * @param mode 'latest': nur der jüngste wartende Auftrag zählt (Vorschau).
   *             'queue': alle Aufträge werden der Reihe nach erledigt (Vorschaubilder).
   */
  constructor(private factory: (() => WorkerLike) | null = GeneratorClient.defaultFactory(), private mode: 'latest' | 'queue' = 'latest') {
    this.spawn();
  }

  static defaultFactory(): (() => WorkerLike) | null {
    if (typeof Worker === 'undefined') return null;
    return () => new Worker(new URL('./generate.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
  }

  private spawn() {
    if (!this.factory) return;
    try {
      const w = this.factory();
      w.onmessage = (ev) => this.onMessage(ev.data);
      w.onerror = () => {
        // Worker unbrauchbar: synchron weiterarbeiten
        w.terminate();
        this.worker = null;
        this.factory = null;
        const job = this.running;
        this.running = null;
        if (job) job.resolve(this.runSync(job));
        this.next();
      };
      this.worker = w;
    } catch {
      this.worker = null;
      this.factory = null;
    }
  }

  private runSync(job: Job): SceneResult {
    try {
      const res = { key: job.key, scene: generate(job.req) };
      this.remember(res);
      return res;
    } catch (err) {
      const e = err as Error & { reducible?: string[] };
      return { key: job.key, error: { name: e.name, message: e.message, reducible: e.reducible } };
    }
  }

  private remember(r: SceneResult) {
    this.cache.set(r.key, r);
    if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value as string);
  }

  private onMessage(data: { id: number; scene?: Scene; error?: SceneResult['error'] }) {
    const job = this.running;
    if (!job || job.id !== data.id) return;
    this.running = null;
    const res: SceneResult = { key: job.key, scene: data.scene, error: data.error };
    if (res.scene) this.remember(res);
    job.resolve(res);
    this.next();
  }

  private next() {
    const job = this.waiting.shift();
    if (job) this.start(job);
  }

  private start(job: Job) {
    const hit = this.cache.get(job.key);
    if (hit) {
      job.resolve(hit);
      this.next();
      return;
    }
    if (!this.worker) {
      job.resolve(this.runSync(job));
      return;
    }
    this.running = job;
    this.worker.postMessage({ id: job.id, req: job.req });
  }

  /** Liefert die Szene für genau diesen Zustand (oder „verworfen“, falls inzwischen ein neuerer Auftrag kam). */
  generate(req: GenerateRequest, opts: { final?: boolean } = {}): Promise<SceneResult> {
    const key = requestKey(req);
    const final = opts.final ?? true;
    const hit = this.cache.get(key);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve) => {
      const job: Job = { id: ++this.seq, key, req, final, resolve };
      if (this.mode === 'latest') {
        for (const w of this.waiting) w.resolve({ key: w.key, cancelled: true });
        this.waiting = [];
      }
      if (!this.running) {
        this.start(job);
        return;
      }
      if (this.running.key === key) {
        // derselbe Zustand läuft bereits: an dessen Ergebnis anhängen
        const prev = this.running.resolve;
        this.running.resolve = (r) => {
          prev(r);
          resolve(r);
        };
        return;
      }
      if (final && this.worker && this.mode === 'latest') {
        // veralteten Auftrag abbrechen
        const stale = this.running;
        this.running = null;
        this.worker.terminate();
        this.aborted++;
        stale.resolve({ key: stale.key, cancelled: true });
        this.spawn();
        this.start(job);
        return;
      }
      this.waiting.push(job);
    });
  }

  /** Läuft gerade ein Auftrag? */
  get busy() {
    return this.running !== null;
  }

  /** Alle wartenden Aufträge verwerfen (z. B. beim Schließen einer Ansicht). */
  clearQueue() {
    for (const w of this.waiting) w.resolve({ key: w.key, cancelled: true });
    this.waiting = [];
  }

  dispose() {
    this.clearQueue();
    this.worker?.terminate();
    this.worker = null;
  }
}
