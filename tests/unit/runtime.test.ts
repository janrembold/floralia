import { describe, expect, it } from 'vitest';
import { generate, requestKey, type GenerateRequest } from '../../src/engine';
import { BudgetError, MAX_CIRCLES } from '../../src/engine/generate';
import { PARAM_SPECS } from '../../src/engine/params';
import { seedFromText } from '../../src/engine/random';
import { combine, firstRound, KEEP_DEFAULT, lineageOf } from '../../src/state/evolve';
import { defaultProject, serializeProject } from '../../src/state/project';
import { protocolEntries, protocolJson, protocolMarkdown } from '../../src/state/protocol';
import { buildSvg } from '../../src/render/exportFile';
import { GeneratorClient, type WorkerLike } from '../../src/workers/client';
import { settings, scene } from '../fixtures/helpers';

/** Nachgebildeter Worker: rechnet erst, wenn der Test es erlaubt. */
class FakeWorker implements WorkerLike {
  static all: FakeWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  inbox: { id: number; req: GenerateRequest }[] = [];
  terminated = false;
  constructor() { FakeWorker.all.push(this); }
  postMessage(msg: unknown) { this.inbox.push(msg as { id: number; req: GenerateRequest }); }
  terminate() { this.terminated = true; }
  finish() {
    const m = this.inbox.shift()!;
    this.onmessage?.({ data: { id: m.id, scene: generate(m.req) } } as MessageEvent);
  }
}

describe('Worker-Client', () => {
  it('bricht veraltete Aufträge ab und verwirft wartende', async () => {
    FakeWorker.all = [];
    const c = new GeneratorClient(() => new FakeWorker());
    const r = (seed: number): GenerateRequest => ({ settings: settings('sonne', { seed }) });
    const p1 = c.generate(r(1), { final: false });
    const p2 = c.generate(r(2), { final: false }); // wartet
    const p3 = c.generate(r(3), { final: false }); // ersetzt 2
    expect((await p2).cancelled).toBe(true);
    const p4 = c.generate(r(4), { final: true }); // bricht 1 ab, ersetzt 3
    expect((await p1).cancelled).toBe(true);
    expect((await p3).cancelled).toBe(true);
    expect(FakeWorker.all[0].terminated).toBe(true);
    expect(c.aborted).toBe(1);
    FakeWorker.all[1].finish();
    const res = await p4;
    expect(res.scene?.stats.circles).toBeGreaterThan(0);
    expect(res.key).toBe(requestKey(r(4)));
    // Ergebnis zwischengespeichert: Export erhält exakt dieselbe Szene
    expect((await c.generate(r(4))).scene).toBe(res.scene);
  });

  it('Warteschlangenmodus erledigt alle Aufträge der Reihe nach', async () => {
    FakeWorker.all = [];
    const c = new GeneratorClient(() => new FakeWorker(), 'queue');
    const ps = [5, 6, 7].map((seed) => c.generate({ settings: settings('sonne', { seed }) }));
    for (let i = 0; i < 3; i++) { await Promise.resolve(); FakeWorker.all[0].finish(); }
    const res = await Promise.all(ps);
    expect(res.every((x) => x.scene && !x.cancelled)).toBe(true);
  });

  it('ohne Worker synchron, Überlast mit Meldung und reduzierbaren Reglern', async () => {
    const c = new GeneratorClient(null);
    const ok = await c.generate({ settings: settings('mineral') });
    expect(ok.scene).toBeDefined();
    expect(MAX_CIRCLES).toBeGreaterThan(100000);
    const e = new BudgetError('zu viel', ['Kreise pro Gruppe']);
    expect(e.reducible).toEqual(['Kreise pro Gruppe']);
  });

  it('schnelle Eingaben: 30 Zwischenstände, nur der letzte zählt', async () => {
    FakeWorker.all = [];
    const c = new GeneratorClient(() => new FakeWorker());
    const ps = Array.from({ length: 30 }, (_, i) => c.generate({ settings: settings('sonne', {}, { branchAmount: i }) }, { final: false }));
    const last = c.generate({ settings: settings('sonne', {}, { branchAmount: 77 }) }, { final: true });
    FakeWorker.all[FakeWorker.all.length - 1].finish();
    const res = await last;
    expect(res.scene).toBeDefined();
    const all = await Promise.all(ps);
    expect(all.filter((x) => x.cancelled).length).toBe(30);
  });

  it('höchste Detailstufe bleibt im Budget', () => {
    const s = scene('mineral', {}, { branchAmount: 100, bloomAmount: 100, depth: 8, circlesPerGroup: 60, innerRings: 4, edgeDensity: 100, size: 200 });
    expect(s.stats.circles).toBeLessThan(MAX_CIRCLES);
  });
});

describe('Interaktive Auswahl', () => {
  const base = settings('mineral');
  it('neun deterministische Varianten innerhalb der Reglergrenzen', () => {
    const a = firstRound(base, KEEP_DEFAULT, 1);
    const b = firstRound(JSON.parse(JSON.stringify(base)), KEEP_DEFAULT, 1);
    expect(a).toEqual(b);
    expect(a.length).toBe(9);
    expect(new Set(a.map((c) => c.settings.seed)).size).toBe(9);
    for (const c of a) {
      for (const spec of PARAM_SPECS) {
        expect(c.settings.params[spec.key]).toBeGreaterThanOrEqual(spec.min);
        expect(c.settings.params[spec.key]).toBeLessThanOrEqual(spec.max);
      }
      expect(c.settings.paletteId).toBe(base.paletteId);
      expect(c.settings.params.pathWidth).toBe(base.params.pathWidth);
    }
    expect(firstRound(base, KEEP_DEFAULT, 2)).not.toEqual(a);
  });

  it('Kombination: Basis wählt die Person, Gruppen ganz von A oder B, Herkunft protokolliert', () => {
    const r = firstRound({ ...base, path: [{ x: 0, y: 0.5 }, { x: 1, y: 0.3 }] }, KEEP_DEFAULT, 1);
    const [A, B] = [r[2], r[5]];
    const kids = combine(A, B, 'B', KEEP_DEFAULT, 2);
    expect(kids.length).toBe(9);
    expect(kids[0].settings.seed).toBe(B.settings.seed);
    expect(kids[0].settings.path).toEqual(B.settings.path);
    for (const k of kids) expect(k.parents).toEqual([A.id, B.id]);
    const k0 = kids[0];
    expect(k0.settings.params.branchAmount).toBe((k0.adopted.wachstum === 'A' ? A : B).settings.params.branchAmount);
    const lin = lineageOf(kids[3]);
    expect(lin.parents).toEqual([A.id, B.id]);
    expect(lin.kept.join(' ')).toMatch(/Palette/);
    expect(combine(A, B, 'B', KEEP_DEFAULT, 2)).toEqual(kids);
    expect(() => combine(A, { ...B, settings: settings('sonne') }, 'A', KEEP_DEFAULT, 3)).toThrow();
  });
});

describe('Werkprotokoll und Textseeds', () => {
  it('unterscheidet bewusste und automatische Angaben und bleibt aus dem SVG', () => {
    const p = defaultProject('sonne');
    p.settings.center = { x: 0.4, y: 0.5 };
    p.settings.params.opening = 90;
    p.notes = 'Öffnung nach rechts gelegt.';
    const s = generate({ settings: p.settings });
    const e = protocolEntries(p, s);
    expect(e.find((x) => x.what === 'Zentrum')!.origin).toBe('bewusst');
    expect(e.find((x) => x.what === 'Bahnpunkte')!.origin).toBe('automatisch');
    expect(e.find((x) => x.what === 'Sichelöffnung')!.origin).toBe('bewusst');
    const md = protocolMarkdown(p, s);
    expect(md).toMatch(/Prüfliste/);
    expect(md).toMatch(/keine rechtliche Prüfung/);
    expect(md).toMatch(/Öffnung nach rechts/);
    expect(JSON.parse(protocolJson(p, s)).pruefliste.length).toBe(5);
    const svg = buildSvg(p, s).svg;
    expect(svg).not.toMatch(/Öffnung nach rechts|Prüfliste|werkprotokoll/i);
  });

  it('Textseed: reproduzierbar, Text wird nicht gespeichert', () => {
    expect(seedFromText('Sonnenblume')).toBe(seedFromText('  Sonnenblume '));
    expect(seedFromText('Sonnenblume')).not.toBe(seedFromText('Kornblume'));
    expect(seedFromText('x')).toBeLessThan(1e6);
    const p = defaultProject('begegnung');
    p.settings.seed = seedFromText('Sonnenblume');
    p.settings.seedB = seedFromText('Kornblume');
    expect(serializeProject(p)).not.toMatch(/Sonnenblume|Kornblume/);
  });
});
