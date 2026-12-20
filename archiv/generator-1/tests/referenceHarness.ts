/**
 * Test-Harness für die Original-HTML: führt das Skript der Referenz in einer
 * VM mit minimalem DOM aus und protokolliert jede Canvas-Zeichenoperation.
 * Der Kontext bildet das Canvas-Verhalten nach (globalAlpha ignoriert Werte
 * außerhalb [0, 1], lineWidth ignoriert Werte ≤ 0).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import type { Scene } from '../../src/engine/scene';

export type Op =
  | { t: 'paper'; style: string }
  | { t: 'transform'; v: number[] }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; style: string; width: number; alpha: number }
  | { t: 'fill'; cx: number; cy: number; r: number; style: string; alpha: number }
  | { t: 'stroke'; cx: number; cy: number; r: number; style: string; width: number; alpha: number };

export const REFERENCE_PATH = fileURLToPath(new URL('../../reference/floralia-referenz.html', import.meta.url));

class RecordingContext {
  ops: Op[] = [];
  private _alpha = 1;
  private _lw = 1;
  fillStyle = '#000000';
  strokeStyle = '#000000';
  lineCap = 'butt';
  private path: { kind: 'line' | 'arc'; v: number[] } | null = null;
  get globalAlpha() { return this._alpha; }
  set globalAlpha(v: number) { if (Number.isFinite(v) && v >= 0 && v <= 1) this._alpha = v; }
  get lineWidth() { return this._lw; }
  set lineWidth(v: number) { if (Number.isFinite(v) && v > 0) this._lw = v; }
  setTransform(...v: number[]) { this.ops.push({ t: 'transform', v: ['set', ...v].slice(1) as number[] }); }
  translate(x: number, y: number) { this.ops.push({ t: 'transform', v: [0, x, y] }); }
  scale(x: number, y: number) { this.ops.push({ t: 'transform', v: [1, x, y] }); }
  fillRect() { this.ops.push({ t: 'paper', style: this.fillStyle }); }
  beginPath() { this.path = null; }
  moveTo(x: number, y: number) { this.path = { kind: 'line', v: [x, y] }; }
  lineTo(x: number, y: number) { this.path!.v.push(x, y); }
  arc(x: number, y: number, r: number) { this.path = { kind: 'arc', v: [x, y, r] }; }
  fill() {
    const [cx, cy, r] = this.path!.v;
    this.ops.push({ t: 'fill', cx, cy, r, style: this.fillStyle, alpha: this._alpha });
  }
  stroke() {
    const p = this.path!;
    if (p.kind === 'line') {
      const [x1, y1, x2, y2] = p.v;
      this.ops.push({ t: 'line', x1, y1, x2, y2, style: this.strokeStyle, width: this._lw, alpha: this._alpha });
    } else {
      const [cx, cy, r] = p.v;
      this.ops.push({ t: 'stroke', cx, cy, r, style: this.strokeStyle, width: this._lw, alpha: this._alpha });
    }
  }
}

export interface ReferenceResult {
  ops: Op[];
  info: string;
}

export function runReference(settings: { seed: number; palette: number; density: number; size: number; alpha: number; depth: number; zoom: number }): ReferenceResult {
  const html = readFileSync(REFERENCE_PATH, 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  const ctx = new RecordingContext();
  const els: Record<string, any> = {};
  const el = (id: string) => {
    if (!els[id]) {
      els[id] = {
        id, value: '', innerHTML: '', textContent: '', selectedIndex: 0, length: 12, children: [] as unknown[],
        append(o: unknown) { this.children.push(o); },
        getContext: () => ctx, width: 2400, height: 1800,
      };
    }
    return els[id];
  };
  const sandbox: any = {
    Math, Number, String, parseInt,
    document: { getElementById: el, querySelectorAll: () => [], oninput: null, createElement: () => ({}) },
    Option: function Option(this: any, t: string) { this.text = t; },
    setTimeout: () => 0,
    URL: {},
  };
  // Startwerte, bevor das Skript render() ausführt
  const seedEl = el('seed');
  seedEl.value = String(settings.seed);
  el('palette').selectedIndex = settings.palette;
  // Regler werden per innerHTML angelegt; die Werte setzen wir direkt
  for (const [id, v] of Object.entries({ density: settings.density, size: settings.size, alpha: settings.alpha, depth: settings.depth, zoom: settings.zoom })) {
    el(id).value = String(v);
  }
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  return { ops: ctx.ops, info: el('info').textContent };
}

/** Szene → dieselbe Operationsfolge, wie sie die Referenz auf dem Canvas ausführt. */
export function sceneToOps(scene: Scene): Op[] {
  const ops: Op[] = [];
  for (const c of scene.commands) {
    if (c.kind === 'line') {
      ops.push({ t: 'line', x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, style: c.stroke, width: c.strokeWidth, alpha: c.strokeOpacity });
    } else if (c.kind === 'circle') {
      ops.push({ t: 'fill', cx: c.cx, cy: c.cy, r: c.r, style: c.fill!, alpha: c.fillOpacity });
      if (c.stroke) ops.push({ t: 'stroke', cx: c.cx, cy: c.cy, r: c.r, style: c.stroke, width: c.strokeWidth, alpha: c.strokeOpacity });
    }
  }
  return ops;
}
